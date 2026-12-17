// The second half of ULudicBridgeSubsystem: a program plays the game, and how well the game runs. The handbook describes both in LUDIC-M08.

#include "LudicBridgeSubsystem.h"

#include "Engine/Engine.h"
#include "Engine/GameInstance.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "GameFramework/Character.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/PlayerState.h"
#include "GameFramework/WorldSettings.h"
#include "HAL/FileManager.h"
#include "HAL/PlatformApplicationMisc.h"
#include "HAL/PlatformMemory.h"
#include "HAL/PlatformMisc.h"
#include "Kismet/GameplayStatics.h"
#include "LudicFrames.h"
#include "LudicRun.h"
#include "LudicText.h"
#include "Misc/App.h"
#include "Misc/CommandLine.h"
#include "Misc/CoreMisc.h"
#include "Misc/FileHelper.h"
#include "Misc/OutputDevice.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Misc/ScopeLock.h"
#include "RHI.h"
#include "UObject/UObjectGlobals.h"

using namespace LudicText;

namespace
{
	constexpr double StepsPerSecond = 60;
	constexpr double ReportSeconds = 10;
	constexpr float LongFrameMs = 100;
	constexpr int32 MaxErrors = 20;
	constexpr double MaxInputWaitSeconds = 1;
	/** A level that has no character for the player by then has none at all. */
	constexpr int32 MaxSettleTicks = 120;
}

/** Gathers the lines that the log marks as errors. They can come from any thread. */
class FLudicErrorLines final : public FOutputDevice
{
public:
	struct FLine { FString Message, Where; };

	FLudicErrorLines() { GLog->AddOutputDevice(this); }
	virtual ~FLudicErrorLines() override { if (GLog) { GLog->RemoveOutputDevice(this); } }

	virtual void Serialize(const TCHAR* Text, ELogVerbosity::Type Verbosity, const FName& Category) override
	{
		const ELogVerbosity::Type Kind = static_cast<ELogVerbosity::Type>(Verbosity & ELogVerbosity::VerbosityMask);
		if (Kind != ELogVerbosity::Error && Kind != ELogVerbosity::Fatal) { return; }
		FLine Line{ FString(Text).TrimStartAndEnd(), Category.ToString() };
		if (Category == TEXT("LogOutputDevice"))
		{
			// A failed ensure writes what failed and where, then the programmer's own words, then one line for each function that led to it.
			FScopeLock Lock(&Guard);
			const bool bIsStart = Line.Message.StartsWith(TEXT("Ensure condition failed"));
			if (bEnsureOpen && !bIsStart && !Lines.IsEmpty() && !Line.Message.IsEmpty() && !Line.Message.StartsWith(TEXT("Stack:"))) { Lines.Last().Message += TEXT(": ") + Line.Message; }
			bEnsureOpen = bIsStart;
			if (!bIsStart) { return; }
			FString What, File, Number;
			if (Line.Message.Split(TEXT("[File:"), &What, &File) && File.Split(TEXT("]"), &File, &Number))
			{
				Number.Split(TEXT("[Line:"), nullptr, &Number);
				Number.Split(TEXT("]"), &Number, nullptr);
				Line = { What.TrimEnd(), FPaths::GetCleanFilename(File) + TEXT(":") + Number.TrimStartAndEnd() };
			}
		}
		FScopeLock Lock(&Guard);
		if (Lines.Num() < 200) { Lines.Add(MoveTemp(Line)); }
	}
	virtual bool CanBeUsedOnAnyThread() const override { return true; }
	virtual bool CanBeUsedOnMultipleThreads() const override { return true; }

	TArray<FLine> Take()
	{
		FScopeLock Lock(&Guard);
		return MoveTemp(Lines);
	}

private:
	FCriticalSection Guard; // The same thread may take it twice.
	TArray<FLine> Lines;
	bool bEnsureOpen = false;
};

/** How well the game runs. */
struct FLudicMeasures
{
	struct FSeenError { FString Message, Where; int32 Count = 1; };
	struct FWorst { float Ms; double AtMs; int32 Step, Frame; };

	FLudicErrorLines ErrorLines;
	TArray<FSeenError> Errors;
	int32 MoreErrors = 0; // since the last report

	TArray<float> Times, Delays;
	TMap<FString, double> LeftOut;
	double PeriodStart = 0, LastFrame = -1, LastLongFrame = -10;
	float Worst = 0;
	int32 WorstAtMs = 0, LongFrames = 0;
	const TCHAR* LeaveOutNext = TEXT("loading");

	double PressAt = -1;
	bool bPressSeen = false, bStoodStill = false;
	FString PressState, StateBefore;

	// Only in the copy that "ludic build" measures.
	TArray<float> All;
	TArray<FWorst> AllWorst;
	double RunMs = 0;
	uint64 MostMemory = 0;
};

// --- Driving the game ---

/** A session that a program played is never a person's. */
bool ULudicBridgeSubsystem::StartDriving()
{
	if (IsRelease() && !bIsCapture) { return false; }
	if (Run)
	{
		UE_LOG(LogLudic, Warning, TEXT("Ludic is still playing. Wait for OnDriveDone before you ask for more."));
		return false;
	}
	MarkAsBot();
	return true;
}

void ULudicBridgeSubsystem::SetWorldPaused(bool bPause)
{
	const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	const UWorld* World = GetGameInstance()->GetWorld();
	if (AWorldSettings* Settings = World ? World->GetWorldSettings() : nullptr) { Settings->SetPauserPlayerState(bPause && PC ? PC->PlayerState.Get() : nullptr); }
	bDriverPaused = bPause;
}

void ULudicBridgeSubsystem::PauseGame()
{
	if (StartDriving()) { SetWorldPaused(true); }
}

void ULudicBridgeSubsystem::ResumeGame()
{
	if (StartDriving()) { SetWorldPaused(false); }
}

void ULudicBridgeSubsystem::StepGame(int32 Frames, const TMap<FString, float>& Inputs)
{
	if (!StartDriving()) { return; }
	const TSharedRef<FLudicRun> Next = MakeShared<FLudicRun>();
	FLudicPlanStep& Step = Next->Steps.AddDefaulted_GetRef();
	Step.Frames = FMath::Max(1, Frames);
	Step.Inputs = Inputs;
	StartRun(Next);
}

void ULudicBridgeSubsystem::RunUntil(const FString& Event, int32 MaxFrames, const TMap<FString, float>& Inputs)
{
	if (!StartDriving()) { return; }
	const TSharedRef<FLudicRun> Next = MakeShared<FLudicRun>();
	FLudicPlanStep& Step = Next->Steps.AddDefaulted_GetRef();
	Step.Event = FLudicRun::EventName(Event);
	Step.MaxFrames = FMath::Max(1, MaxFrames);
	Step.Inputs = Inputs;
	StartRun(Next);
}

void ULudicBridgeSubsystem::ResetGame(int32 NewSeed)
{
	if (!StartDriving()) { return; }
	const TSharedRef<FLudicRun> Next = MakeShared<FLudicRun>();
	Next->Seed = NewSeed;
	StartRun(Next);
}

bool ULudicBridgeSubsystem::DriveFile(const FString& File, const FString& ResultFile)
{
	if (!StartDriving()) { return false; }
	FString Text, Error = TEXT("it cannot be read");
	const TSharedRef<FLudicRun> Next = MakeShared<FLudicRun>();
	if (!FFileHelper::LoadFileToString(Text, *File) || !FLudicRun::Parse(Text, *Next, Error))
	{
		UE_LOG(LogLudic, Error, TEXT("The drive file cannot be played: %s."), *Error);
		return false;
	}
	if (!Next->Seed.IsSet()) { Next->Seed = Seed; }
	Next->bAtNormalSpeed = bIsCapture;
	Next->Finished = [this, ResultFile](const FLudicRun& Played) { if (!ResultFile.IsEmpty()) { WriteResult(&Played, ResultFile, true); } };
	StartRun(Next);
	return true;
}

void ULudicBridgeSubsystem::StartRun(const TSharedRef<FLudicRun>& Next)
{
	Run = Next;
	HeldInputs.Reset();
	Measures->LeaveOutNext = TEXT("paused");
	bFixedStepBefore = FApp::UseFixedTimeStep();
	FixedDeltaBefore = FApp::GetFixedDeltaTime();
	if (!Run->bAtNormalSpeed)
	{
		// The engine then no longer waits for real time, and each frame is exactly one step.
		FApp::SetFixedDeltaTime(1 / StepsPerSecond);
		FApp::SetUseFixedTimeStep(true);
	}
	if (UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient())
	{
		bIgnoredInputBeforeRun = Viewport->IgnoreInput();
		Viewport->SetIgnoreInput(true); // A hand on the keyboard must not change the run.
	}
	if (Run->Seed.IsSet())
	{
		Seed = *Run->Seed;
		Run->Phase = FLudicRun::EPhase::Loading;
		UWorld* World = GetGameInstance()->GetWorld();
		UGameplayStatics::OpenLevel(World, FName(*UWorld::RemovePIEPrefix(World->GetOutermost()->GetName())));
		return;
	}
	Run->Phase = FLudicRun::EPhase::Settling;
	Run->SettleTicks = MaxSettleTicks; // The level is there already.
}

void ULudicBridgeSubsystem::OnLevelLoads(const FString&) { Measures->LeaveOutNext = TEXT("loading"); }

void ULudicBridgeSubsystem::OnLevelLoaded(UWorld* World)
{
	Measures->LeaveOutNext = TEXT("loading");
	if (!Run || Run->Phase != FLudicRun::EPhase::Loading || World != GetGameInstance()->GetWorld()) { return; }
	// Nothing in the new level has moved yet.
	SetWorldPaused(true);
	FMath::RandInit(Seed);
	FMath::SRandInit(Seed);
	Frame = 0;
	GameSeconds = 0;
	Run->Phase = FLudicRun::EPhase::Settling;
}

void ULudicBridgeSubsystem::OnWorldTickStarts(UWorld* World, ELevelTick, float)
{
	if (!Run || World != GetGameInstance()->GetWorld()) { return; }
	if (Run->Phase == FLudicRun::EPhase::Settling)
	{
		const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
		const bool bIsReady = ++Run->SettleTicks > 3 && PC && PC->GetPawn();
		if (!bIsReady && Run->SettleTicks < MaxSettleTicks) { return; }
		Run->Phase = FLudicRun::EPhase::Playing;
		Run->Begin(StateValues(Frame));
		if (!Run->IsOver()) { SetWorldPaused(false); }
	}
	bInGameStep = !World->IsPaused();
	if (Run->Phase == FLudicRun::EPhase::Playing && !Run->IsOver() && !World->IsPaused()) { ApplyInputs(); }
}

void ULudicBridgeSubsystem::OnWorldTickEnds(UWorld* World, ELevelTick, float)
{
	if (World != GetGameInstance()->GetWorld()) { return; }
	bInGameStep = false;
	if (!World->IsPaused())
	{
		// An error in this frame belongs to the step that played it.
		if (Run && Run->Phase == FLudicRun::EPhase::Playing) { NoteErrors(); }
		const int32 StepBefore = Run ? Run->StepNumber() : 0;
		GameSeconds += World->GetDeltaSeconds();
		// At normal speed, a frame can be shorter or longer than a step.
		for (const int32 Steps = FMath::FloorToInt32(GameSeconds * StepsPerSecond + 0.01); Frame < Steps;)
		{
			Frame++;
			if (Run && Run->Phase == FLudicRun::EPhase::Playing) { Run->Stepped(StateValues(Frame)); }
			// The next step of the file has inputs of its own, and the game gets those in the next frame. Until then its time does not run.
			if (Run && Run->StepNumber() != StepBefore) { break; }
		}
	}
	if (Run && Run->Phase == FLudicRun::EPhase::Playing && Run->IsOver()) { FinishRun(); }
}

void ULudicBridgeSubsystem::FinishRun()
{
	SetWorldPaused(true);
	FApp::SetUseFixedTimeStep(bFixedStepBefore);
	FApp::SetFixedDeltaTime(FixedDeltaBefore);
	if (UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient()) { Viewport->SetIgnoreInput(bIgnoredInputBeforeRun); }
	if (ACharacter* Character = GetPlayerCharacter()) { Character->StopJumping(); }
	Measures->LeaveOutNext = TEXT("paused");
	const TSharedPtr<FLudicRun> Played = MoveTemp(Run);
	Run.Reset();
	if (Played->Finished) { Played->Finished(*Played); }
	OnDriveDone.Broadcast(!Played->bFailed, Played->Steps.IsEmpty() ? GetStateJson() : Played->LastState);
}

ACharacter* ULudicBridgeSubsystem::GetPlayerCharacter() const
{
	const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	return PC ? Cast<ACharacter>(PC->GetPawn()) : nullptr;
}

/** Runs before the character moves in this frame. */
void ULudicBridgeSubsystem::ApplyInputs()
{
	const TMap<FString, float>& Inputs = Run->Now()->Inputs;
	const auto Get = [](const TMap<FString, float>& From, const TCHAR* Name) { const float* Value = From.Find(Name); return Value ? *Value : 0.f; };
	for (const TPair<FString, float>& Input : Inputs)
	{
		if (Get(HeldInputs, *Input.Key) != Input.Value) { OnDriveInput.Broadcast(Input.Key, Input.Value); }
	}
	for (const TPair<FString, float>& Input : HeldInputs)
	{
		if (Input.Value != 0 && !Inputs.Contains(Input.Key)) { OnDriveInput.Broadcast(Input.Key, 0); }
	}
	if (ACharacter* Character = GetPlayerCharacter())
	{
		const FRotator Facing(0, Character->GetControlRotation().Yaw, 0);
		Character->AddMovementInput(FRotationMatrix(Facing).GetScaledAxis(EAxis::X), Get(Inputs, TEXT("forward")));
		Character->AddMovementInput(FRotationMatrix(Facing).GetScaledAxis(EAxis::Y), Get(Inputs, TEXT("move")));
		// In degrees for each 1/60 s, however long this frame is.
		const float Share = Run->bAtNormalSpeed ? GetGameInstance()->GetWorld()->GetDeltaSeconds() * StepsPerSecond : 1;
		if (APlayerController* PC = Cast<APlayerController>(Character->GetController()))
		{
			const FRotator Turn(Get(Inputs, TEXT("look_pitch")) * Share, Get(Inputs, TEXT("look_yaw")) * Share, 0);
			if (!Turn.IsZero()) { PC->SetControlRotation(PC->GetControlRotation() + Turn); }
		}
		const bool bJump = Get(Inputs, TEXT("jump")) != 0, bJumped = Get(HeldInputs, TEXT("jump")) != 0;
		if (bJump && !bJumped) { Character->Jump(); }
		if (!bJump && bJumped) { Character->StopJumping(); }
	}
	HeldInputs = Inputs;
}

void ULudicBridgeSubsystem::SetStateValue(const FString& Name, const FString& Value)
{
	const FString Json = IsSame(Value, TEXT("true")) || IsSame(Value, TEXT("false")) ? Value : ToJson(Value);
	if (TPair<FString, FString>* Known = OwnState.FindByPredicate([&Name](const TPair<FString, FString>& S) { return IsSame(S.Key, Name); })) { Known->Value = Json; }
	else { OwnState.Emplace(Name, Json); }
}

/** What matters to the outcome: what the game reports, or else where the player's character is and how it moves. */
TArray<TPair<FString, FString>> ULudicBridgeSubsystem::GameState() const
{
	if (!OwnState.IsEmpty()) { return OwnState; }
	TArray<TPair<FString, FString>> State;
	const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	if (const APawn* Pawn = PC ? PC->GetPawn() : nullptr)
	{
		const FVector Place = Pawn->GetActorLocation(), Speed = Pawn->GetVelocity();
		State.Emplace(TEXT("x"), Rounded(Place.X));
		State.Emplace(TEXT("y"), Rounded(Place.Y));
		State.Emplace(TEXT("z"), Rounded(Place.Z));
		State.Emplace(TEXT("speed"), Rounded(Speed.Size2D()));
		State.Emplace(TEXT("rising"), Rounded(Speed.Z));
	}
	return State;
}

TArray<TPair<FString, FString>> ULudicBridgeSubsystem::StateValues(int32 AtFrame) const
{
	TArray<TPair<FString, FString>> State = GameState();
	State.Emplace(TEXT("frame"), FString::FromInt(AtFrame));
	State.Emplace(TEXT("time_ms"), Rounded(AtFrame * 1000 / StepsPerSecond, 1000));
	State.Emplace(TEXT("seed"), FString::FromInt(Seed));
	return State;
}

FString ULudicBridgeSubsystem::GetStateJson() const { return FLudicRun::ToJson(StateValues(Frame)); }

void ULudicBridgeSubsystem::NoteForRun(const FString& Event)
{
	if (Run) { Run->NoteEvent(Event, StateValues(bInGameStep ? Frame + 1 : Frame)); } // The step in which it happens is counted when it is over.
}

// --- How well the game runs ---

void ULudicBridgeSubsystem::StartMeasuring()
{
	Measures = MakeShared<FLudicMeasures>();
	TickStartHandle = FWorldDelegates::OnWorldTickStart.AddUObject(this, &ULudicBridgeSubsystem::OnWorldTickStarts);
	TickEndHandle = FWorldDelegates::OnWorldTickEnd.AddUObject(this, &ULudicBridgeSubsystem::OnWorldTickEnds);
	LoadHandle = FCoreUObjectDelegates::PreLoadMap.AddUObject(this, &ULudicBridgeSubsystem::OnLevelLoads);
	LoadedHandle = FCoreUObjectDelegates::PostLoadMapWithWorld.AddUObject(this, &ULudicBridgeSubsystem::OnLevelLoaded);
}

void ULudicBridgeSubsystem::StopMeasuring()
{
	FWorldDelegates::OnWorldTickStart.Remove(TickStartHandle);
	FWorldDelegates::OnWorldTickEnd.Remove(TickEndHandle);
	FCoreUObjectDelegates::PreLoadMap.Remove(LoadHandle);
	FCoreUObjectDelegates::PostLoadMapWithWorld.Remove(LoadedHandle);
	if (Run) { FApp::SetUseFixedTimeStep(bFixedStepBefore); }
	Run.Reset();
	Measures.Reset();
}

void ULudicBridgeSubsystem::NoteErrors()
{
	for (const FLudicErrorLines::FLine& Line : Measures->ErrorLines.Take())
	{
		if (!IsRecording()) { continue; }
		Measures->MoreErrors++;
		const FString Message = Line.Message.Left(300);
		if (FLudicMeasures::FSeenError* Known = Measures->Errors.FindByPredicate([&](const FLudicMeasures::FSeenError& E) { return E.Message == Message && E.Where == Line.Where; })) { Known->Count++; }
		else if (Measures->Errors.Num() < MaxErrors)
		{
			Measures->Errors.Add({ Message, Line.Where });
			Record(EventJson(TEXT("error"), FString::Printf(TEXT(",\"message\":%s,\"where\":%s,\"count\":1"), *Quote(Message), *Quote(Line.Where))));
		}
		if (Run) { Run->FailStep(FString::Printf(TEXT("{\"message\":%s,\"where\":%s}"), *Quote(Message), *Quote(Line.Where)), StateValues(Frame)); }
	}
}

/** Runs once for each frame, after the game has moved. */
void ULudicBridgeSubsystem::Measure()
{
	NoteErrors();
	PlayFromCommandLine();

	FLudicMeasures& M = *Measures;
	const double Now = FPlatformTime::Seconds();
	const double Before = M.LastFrame;
	M.LastFrame = Now;
	if (Before < 0 || !IsRecording()) { return; }
	NoteInputDelay();
	const float Ms = static_cast<float>((Now - Before) * 1000);
	const TCHAR* Reason = M.LeaveOutNext;
	if (!Reason && (bDriverPaused || (Run && !Run->bAtNormalSpeed))) { Reason = TEXT("paused"); }
	// The window of a measured copy may open behind others, and nobody has to click on it.
	if (!Reason && !bIsCapture && FApp::CanEverRender() && !FPlatformApplicationMisc::IsThisApplicationForeground()) { Reason = TEXT("hidden"); }
	M.LeaveOutNext = nullptr;
	if (Reason)
	{
		M.LeftOut.FindOrAdd(Reason) += Ms;
		M.PressAt = -1;
		return;
	}
	if (M.Times.IsEmpty()) { M.PeriodStart = Now; }
	M.Times.Add(Ms);
	if (Ms > M.Worst)
	{
		M.Worst = Ms;
		M.WorstAtMs = NowMs();
	}
	if (Ms > LongFrameMs)
	{
		M.LongFrames++;
		if (Now - M.LastLongFrame >= 1)
		{
			M.LastLongFrame = Now;
			Record(EventJson(TEXT("long_frame"), TEXT(",\"ms\":") + Rounded(Ms, 10)));
		}
	}
	if (bIsCapture)
	{
		M.RunMs += Ms;
		M.All.Add(Ms);
		M.AllWorst.Add({ Ms, M.RunMs, Run ? Run->StepNumber() : 0, Frame });
		M.AllWorst.Sort([](const FLudicMeasures::FWorst& A, const FLudicMeasures::FWorst& B) { return A.Ms > B.Ms; });
		if (M.AllWorst.Num() > 5) { M.AllWorst.SetNum(5); }
		if (M.All.Num() % 30 == 1) { M.MostMemory = FMath::Max<uint64>(M.MostMemory, FPlatformMemory::GetStats().UsedPhysical); }
	}
	if (Now - M.PeriodStart >= ReportSeconds) { ReportFrames(); }
}

/** Sums up what happened since the last report. */
void ULudicBridgeSubsystem::ReportFrames()
{
	FLudicMeasures& M = *Measures;
	if (!IsRecording() || (M.Times.IsEmpty() && !M.MoreErrors)) { return; }
	using namespace LudicFrames;
	TArray<FString> LeftOut;
	for (const TPair<FString, double>& Part : M.LeftOut) { LeftOut.Add(Quote(Part.Key) + TEXT(":") + Rounded(Part.Value, 1)); }
	const bool bAny = !M.Times.IsEmpty();
	const FString Report = FString::Printf(TEXT(",\"seconds\":%s,\"frames\":%d,\"p50_ms\":%s,\"p95_ms\":%s,\"p99_ms\":%s,\"worst_ms\":%s,\"worst_at_ms\":%s,\"long_frames\":%d,\"errors\":%d,\"histogram\":%s,\"left_out_ms\":{%s}"),
		*Rounded(Sum(M.Times) / 1000), M.Times.Num(), *Percentile(M.Times, 0.5), *Percentile(M.Times, 0.95), *Percentile(M.Times, 0.99), bAny ? *Rounded(M.Worst, 10) : TEXT("null"),
		bAny ? *FString::FromInt(M.WorstAtMs) : TEXT("null"), M.LongFrames, M.MoreErrors, *Histogram(M.Times), *FString::Join(LeftOut, TEXT(",")));
	Record(EventJson(TEXT("frame_report"), Report));
	if (!M.Delays.IsEmpty())
	{
		Record(EventJson(TEXT("input_delay"), FString::Printf(TEXT(",\"count\":%d,\"p50_ms\":%s,\"p95_ms\":%s,\"histogram\":%s"), M.Delays.Num(), *Percentile(M.Delays, 0.5), *Percentile(M.Delays, 0.95), *Histogram(M.Delays))));
	}
	M.Times.Reset();
	M.Delays.Reset();
	M.LeftOut.Reset();
	M.Worst = 0;
	M.LongFrames = M.MoreErrors = 0;
}

/** Only while the state stood still, because in a moving game nobody can tell what the key changed. */
void ULudicBridgeSubsystem::NotePress()
{
	FLudicMeasures& M = *Measures;
	if (bIsBot || bAsking || M.PressAt >= 0 || !M.bStoodStill) { return; }
	M.PressAt = FPlatformTime::Seconds();
	M.PressState = M.StateBefore;
	M.bPressSeen = false;
}

/** Counts from the moment Unreal got the key to the frame after the one that drew its effect. */
void ULudicBridgeSubsystem::NoteInputDelay()
{
	if (bIsBot) { return; }
	FLudicMeasures& M = *Measures;
	const double Now = FPlatformTime::Seconds();
	if (M.PressAt >= 0 && M.bPressSeen)
	{
		M.Delays.Add(static_cast<float>((Now - M.PressAt) * 1000));
		M.PressAt = -1;
	}
	const FString State = FLudicRun::ToJson(GameState());
	if (M.PressAt >= 0 && !IsSame(State, M.PressState)) { M.bPressSeen = true; }
	else if (M.PressAt >= 0 && Now - M.PressAt > MaxInputWaitSeconds) { M.PressAt = -1; }
	M.bStoodStill = IsSame(State, M.StateBefore);
	M.StateBefore = State;
}

// --- Started from the command line, or as the copy that "ludic build" measures ---

void ULudicBridgeSubsystem::PlayFromCommandLine()
{
	if (CommandLine == ECommandLine::Done) { return; }
	if (CommandLine == ECommandLine::NotRead)
	{
		FParse::Value(FCommandLine::Get(), TEXT("-ludicResult="), CommandLineResult, false);
		if (bIsCapture) { CommandLinePlan = FPaths::ProjectContentDir() / TEXT("Ludic/ludic.drive.json"); }
		else if (!IsRelease()) { FParse::Value(FCommandLine::Get(), TEXT("-ludicDrive="), CommandLinePlan, false); }
		CommandLine = CommandLineResult.IsEmpty() || CommandLinePlan.IsEmpty() ? ECommandLine::Done : ECommandLine::Waiting;
		if (CommandLine == ECommandLine::Done) { return; }
		MarkAsBot();
		if (bIsCapture)
		{
			// Nobody expects sound from a test run.
			FApp::SetVolumeMultiplier(0);
			FApp::SetUnfocusedVolumeMultiplier(0);
		}
	}
	const double Now = FPlatformTime::Seconds();
	if (CommandLine == ECommandLine::Waiting)
	{
		const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
		const bool bHasPawn = PC && PC->GetPawn() && PC->GetWorld()->HasBegunPlay();
		if (!PC || (!bHasPawn && ++WaitedTicks < MaxSettleTicks)) { return; }
		LoadMs = (Now - GStartTime) * 1000;
		if (bIsCapture && !IFileManager::Get().FileExists(*CommandLinePlan))
		{
			// Nobody wrote a drive file, so this only shows that the game runs.
			CommandLine = ECommandLine::Watching;
			WatchUntil = Now + 2;
			return;
		}
		CommandLine = ECommandLine::Done;
		if (!DriveFile(CommandLinePlan, CommandLineResult))
		{
			NoteErrors();
			WriteResult(nullptr, CommandLineResult, true);
		}
		return;
	}
	if (Now < WatchUntil && Measures->Errors.IsEmpty()) { return; }
	CommandLine = ECommandLine::Done;
	WriteResult(nullptr, CommandLineResult, false);
}

void ULudicBridgeSubsystem::WriteResult(const FLudicRun* Played, const FString& File, bool bPlayed)
{
	NoteErrors();
	const FLudicMeasures& M = *Measures;
	const bool bPassed = M.Errors.IsEmpty() && (Played ? Played->IsComplete() : !bPlayed && !M.All.IsEmpty());
	FString Json = FString::Printf(TEXT("{\"schema_version\":\"1.0.0\",\"kind\":\"ludic-drive-result\",\"source\":\"bot\",\"game\":%s,\"pace\":%s,\"seed\":%d,\"passed\":%s,\"steps\":[%s],\"final_state\":%s,\"errors\":[%s],\"build\":%s"),
		*Quote(GameName()), bIsCapture ? TEXT("\"normal\"") : TEXT("\"fast\""), Seed, bPassed ? TEXT("true") : TEXT("false"), Played ? *FString::Join(Played->Done, TEXT(",")) : TEXT(""),
		Played ? *Played->LastState : TEXT("null"),
		*FString::JoinBy(M.Errors, TEXT(","), [](const FLudicMeasures::FSeenError& E) { return FString::Printf(TEXT("{\"message\":%s,\"where\":%s,\"count\":%d}"), *Quote(E.Message), *Quote(E.Where), E.Count); }),
		*BuildJson());
	TArray<FString> Parts;
	for (const TPair<FString, double>& V : Values) { Parts.Add(Quote(V.Key) + FString::Printf(TEXT(":%.9g"), V.Value)); }
	Json += FString::Printf(TEXT(",\"tuning\":{\"variant\":%s,\"values\":{%s}}"), *Quote(ActiveVariant), *FString::Join(Parts, TEXT(",")));
	if (bIsCapture)
	{
		using namespace LudicFrames;
		FVector2D Size(0, 0);
		if (const UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient()) { Viewport->GetViewportSize(Size); }
		Json += FString::Printf(TEXT(",\"played\":%s,\"device\":{\"graphics\":%s,\"graphics_api\":%s,\"width\":%d,\"height\":%d}"), bPlayed ? TEXT("true") : TEXT("false"),
			*Quote(GRHIAdapterName), *Quote(GDynamicRHI ? GDynamicRHI->GetName() : TEXT("none")), static_cast<int32>(Size.X), static_cast<int32>(Size.Y));
		const uint64 Memory = FMath::Max<uint64>(M.MostMemory, FPlatformMemory::GetStats().UsedPhysical);
		Json += FString::Printf(TEXT(",\"performance\":{\"seconds\":%s,\"frames\":%d,\"p50_ms\":%s,\"p95_ms\":%s,\"p99_ms\":%s,\"worst\":[%s],\"histogram\":%s,\"load_ms\":%s,\"memory_mb\":%s}"),
			*Rounded(M.RunMs / 1000), M.All.Num(), *Percentile(M.All, 0.5, 100), *Percentile(M.All, 0.95, 100), *Percentile(M.All, 0.99, 100),
			*FString::JoinBy(M.AllWorst, TEXT(","), [](const FLudicMeasures::FWorst& W) { return FString::Printf(TEXT("{\"ms\":%s,\"at_ms\":%s,\"step\":%s,\"frame\":%d}"), *Rounded(W.Ms, 10), *Rounded(W.AtMs, 1), W.Step ? *FString::FromInt(W.Step) : TEXT("null"), W.Frame); }),
			*Histogram(M.All), *Rounded(LoadMs, 1), *Rounded(Memory / 1048576.0, 10));
	}
	// Whoever waits for this file must never read half of it.
	const FString Part = File + TEXT(".part");
	if (!FFileHelper::SaveStringToFile(Json + TEXT("}\n"), *Part, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM) || !IFileManager::Get().Move(*File, *Part))
	{
		UE_LOG(LogLudic, Error, TEXT("Could not write %s"), *File);
	}
	if (File == CommandLineResult) { FPlatformMisc::RequestExit(false); }
}
