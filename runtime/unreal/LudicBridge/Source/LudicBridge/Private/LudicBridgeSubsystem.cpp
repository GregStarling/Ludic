#include "LudicBridgeSubsystem.h"

#include "Camera/CameraComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/Engine.h"
#include "Engine/GameInstance.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/InputSettings.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpectatorPawn.h"
#include "GameFramework/SpringArmComponent.h"
#include "HAL/FileManager.h"
#include "HttpManager.h"
#include "HttpModule.h"
#include "InputCoreTypes.h"
#include "InputKeyEventArgs.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "LudicPlayer.h"
#include "LudicTesterPrompt.h"
#include "LudicText.h"
#include "Misc/App.h"
#include "Misc/CommandLine.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/EngineVersion.h"
#include "Misc/FileHelper.h"
#include "Misc/Guid.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

DEFINE_LOG_CATEGORY(LogLudic);

using namespace LudicText;

namespace
{
	/** Someone who only watches has no character. */
	bool IsCharacter(const APawn* Pawn) { return Pawn && !Pawn->IsA<ASpectatorPawn>(); }

	const TCHAR* LudicFolder = TEXT("Ludic");

	/** The reasons why an attempt starts. The handbook explains them in LUDIC-M09. */
	const TCHAR* Reasons[] = { TEXT("first"), TEXT("player"), TEXT("auto"), TEXT("program"), TEXT("unknown") };

	/** A number, or null for a value that was not there. */
	FString NumberJson(const TOptional<double>& Value) { return Value.IsSet() ? FString::Printf(TEXT("%.9g"), *Value) : FString(TEXT("null")); }

	/** "ludic release-check" looks for these texts in finished builds. */
#if LUDIC_RELEASE
	const TCHAR* BuiltAs = TEXT("LUDIC_MODE_RELEASE");
#else
	const TCHAR* BuiltAs = TEXT("LUDIC_MODE_DEVELOPMENT");
#endif
}

void ULudicBridgeSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	StartSeconds = LastInputSeconds = FPlatformTime::Seconds();
	StartedAt = FDateTime::UtcNow().ToIso8601();
	// The random part keeps two games apart that start in the same second.
	SessionId = FString::Printf(TEXT("SES-UNREAL-%lld-%s"), FDateTime::UtcNow().ToUnixTimestamp(), *FGuid::NewGuid().ToString().Left(8).ToLower());
	bIsBot = FApp::IsUnattended() || !FApp::CanEverRender() || GIsAutomationTesting;

	StartMeasuring();

#if !LUDIC_RELEASE
	FString Studio;
	if (FParse::Value(FCommandLine::Get(), TEXT("LudicStudio="), Studio))
	{
		StudioUrl = Studio;
		bSyncToStudio = true;
	}
	FString Scheme, Host;
	if (bSyncToStudio && !(StudioUrl.Split(TEXT("://"), &Scheme, &Host) && !Host.IsEmpty()))
	{
		UE_LOG(LogLudic, Warning, TEXT("StudioUrl is \"%s\", which is no address, so nothing is sent to Studio. In DefaultGame.ini it needs quotation marks: StudioUrl=\"http://127.0.0.1:4173\""), *StudioUrl);
		bSyncToStudio = false;
	}
#endif

#if !WITH_EDITOR
	// Written by "ludic build". The editor runs the project as it is now, so a stamp could be old there.
	FString Raw;
	if (FFileHelper::LoadFileToString(Raw, *(FPaths::ProjectContentDir() / LudicFolder / TEXT("ludic.build.json")), FFileHelper::EHashOptions::None, FILEREAD_Silent)) { UseStamp(Raw); }
#endif
	if (IsRelease()) { bSyncToStudio = bSavePlaytestAtEnd = bVariantKeys = bAskTester = false; }
	if (bIsCapture) { bSyncToStudio = bSavePlaytestAtEnd = false; }
#if !WITH_EDITOR
	// In the editor the maker usually plays. A packaged test version goes to testers, who are asked before anything leaves memory.
	bAsksFirst = IsRecording() && !bIsBot && !bIsCapture;
#endif
	Connection = bSyncToStudio ? TEXT("connecting") : TEXT("none");

	LoadTuning();
	TrackEvent(TEXT("session_start"), { { TEXT("engine"), TEXT("unreal") } });
	if (bAskTester) { AskTester(); }
	Ticker = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateUObject(this, &ULudicBridgeSubsystem::Tick));
}

void ULudicBridgeSubsystem::UseStamp(const FString& Raw)
{
	TSharedPtr<FJsonObject> Parsed;
	if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Raw), Parsed) || !Parsed.IsValid())
	{
		UE_LOG(LogLudic, Warning, TEXT("Ignored ludic.build.json, because it is not valid JSON."));
		return;
	}
	Stamp = Raw.TrimStartAndEnd();
	if (Parsed->TryGetBoolField(TEXT("capture"), bIsCapture) && bIsCapture) { bIsBot = true; }
	// A release has its values in the stamp, so a tuning file that somebody adds does nothing.
	const TSharedPtr<FJsonObject>* Promoted = nullptr;
	const TSharedPtr<FJsonObject>* List = nullptr;
	if (!IsRelease() || !Parsed->TryGetObjectField(TEXT("tuning"), Promoted) || !(*Promoted)->TryGetObjectField(TEXT("values"), List)) { return; }
	(*Promoted)->TryGetStringField(TEXT("variant"), ActiveVariant);
	for (const auto& Value : (*List)->Values)
	{
		double Number = 0;
		if (Value.Value->TryGetNumber(Number)) { Values.Add(FString(*Value.Key), Number); }
	}
	NoteTuning();
}

void ULudicBridgeSubsystem::Deinitialize()
{
	FTSTicker::GetCoreTicker().RemoveTicker(Ticker);
	if (UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient()) { Viewport->OnInputKey().Remove(KeyHandle); }
	ClosePrompt();
	StopWaitingForScreenshot();
	NoteChanges();
	FinishSending();
	// Play data that did not reach Studio is not lost.
	if (MayKeep() && (bSavePlaytestAtEnd || (bSyncToStudio && SentEvents < Events.Num())))
	{
		const FString Path = ExportPlaytestBundle();
		if (!Path.IsEmpty()) { UE_LOG(LogLudic, Display, TEXT("Saved this playtest in %s"), *Path); }
	}
	StopMeasuring();
	bClosed = true;
	Super::Deinitialize();
}

bool ULudicBridgeSubsystem::Tick(float)
{
	// Real time, so a test that runs the game faster still looks for changes at the same pace.
	const double Now = FPlatformTime::Seconds();
	Measure();
	if (ReloadCheckSeconds > 0 && Now >= NextReloadCheck) { LoadTuning(); }
	if (ChangesDue > 0 && Now >= ChangesDue) { NoteChanges(); }

	if (!KeyHandle.IsValid())
	{
		// The window opens after this object is made.
		if (UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient()) { KeyHandle = Viewport->OnInputKey().AddUObject(this, &ULudicBridgeSubsystem::OnKey); }
	}
	APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	if (bTrackAttempts) { FollowAttempts(PC); }
	else { LostSeconds = -1; }
	APawn* Pawn = PC ? PC->GetPawn() : nullptr;
	if (Pawn && (Pawn != AppliedPawn.Get() || AppliedRevision != Revision)) { ApplyToPawn(Pawn); }
	if (bAsking) { ShowPrompt(); }

	// Holding a key is playing, and nobody can play while the game is paused.
	const UGameViewportClient* Window = GetGameInstance()->GetGameViewportClient();
	if (bAsking || !Window || !Window->Viewport || !Window->Viewport->HasFocus()) { HeldKeys.Reset(); }
	if (!HeldKeys.IsEmpty() || (PC && PC->IsPaused())) { LastInputSeconds = Now; }
	if (bInActivePlay && LostSeconds < 0 && !bAsking && !bHesitationLogged && Now - LastInputSeconds >= HesitationSeconds)
	{
		bHesitationLogged = true;
		const int32 AtMs = NowMs();
		Record(EventJson(TEXT("hesitation"), FString::Printf(TEXT(",\"idle_ms\":%d"), FMath::RoundToInt32((Now - LastInputSeconds) * 1000))));
		TakeMoment(TEXT("hesitation"), AtMs);
	}
	SendNews();
	return true;
}

/** Only runs for keys the game itself gets, so not while the tester answers the question. */
void ULudicBridgeSubsystem::OnKey(const FInputKeyEventArgs& Key)
{
	if (Key.Event == IE_Released) { HeldKeys.Remove(Key.Key); }
	if (Key.Event != IE_Pressed) { return; } // A key that repeats while held is no new press.
	HeldKeys.Add(Key.Key);
	NotePress();
	const TCHAR* Variant = !bVariantKeys ? nullptr : Key.Key == EKeys::One ? TEXT("A") : Key.Key == EKeys::Two ? TEXT("B") : Key.Key == EKeys::Three ? TEXT("C") : nullptr;
	if (!Variant) { return MarkInputActivity(); }
	// Ludic's own keys are no play, but nobody hesitates while pressing them.
	LastInputSeconds = FPlatformTime::Seconds();
	bHesitationLogged = false;
	SwitchVariant(Variant, TEXT("overlay"));
}

/** Turns what happens to the player's character into attempts. The handbook explains the rules under "Unreal Projects". */
void ULudicBridgeSubsystem::FollowAttempts(APlayerController* PC)
{
	if (PC != AttemptController.Get())
	{
		if (APlayerController* Old = AttemptController.Get()) { Old->OnPossessedPawnChanged.RemoveDynamic(this, &ULudicBridgeSubsystem::OnPawnChanged); }
		if (PC) { PC->OnPossessedPawnChanged.AddUniqueDynamic(this, &ULudicBridgeSubsystem::OnPawnChanged); }
		AttemptController = PC;
	}
	UWorld* World = GetGameInstance()->GetWorld();
	if (World != AttemptWorld.Get())
	{
		// The character went away with its level. That is no failure, so an attempt goes on in the next level.
		AttemptWorld = World;
		AttemptPawn.Reset();
		LostSeconds = -1;
	}

	APawn* Pawn = PC ? PC->GetPawn() : nullptr;
	if (!IsCharacter(Pawn))
	{
		if (AttemptPawn.IsExplicitlyNull()) { return; }
		NoteLoss();
		if (!AttemptPawn.IsStale()) { return; } // It is still there, so this can be a death or a cutscene. What the player gets next tells.
		FailLostAttempt();
		if (FPlatformTime::Seconds() - LostSeconds < GetParam(TEXT("retryDelayMs"), 1000) / 1000) { return; }
		AttemptPawn.Reset();
		AGameModeBase* Mode = World->GetAuthGameMode();
		if (!Mode || !PC || Pawn || PC->IsInState(NAME_Spectating)) { return; }
		Mode->RestartPlayer(PC);
		Pawn = PC->GetPawn();
		if (!IsCharacter(Pawn)) { return; }
		if (NextReason.IsEmpty()) { NextReason = TEXT("auto"); } // Ludic brought the character back, not the player.
	}

	const bool bOldIsGone = AttemptPawn.IsExplicitlyNull() || AttemptPawn.IsStale();
	const bool bHadNone = LostSeconds >= 0;
	if (Pawn == AttemptPawn.Get() && !bHadNone) { return; }
	// An actor keeps its time with less precision than the level does.
	const bool bIsNew = World->GetTimeSeconds() - Pawn->GetGameTimeSinceCreation() > NewSince - 0.01;
	if (bHadNone && bIsNew) { FailLostAttempt(); }
	if (!bInActivePlay && (bOldIsGone || bIsNew || (bStartAfterAnswer && !bAsking))) { TrackEvent(TEXT("attempt_start"), {}); }
	if (IsSame(NextReason, TEXT("auto"))) { NextReason.Reset(); }
	if (bHadNone) { LastInputSeconds = FPlatformTime::Seconds(); } // Nobody can play without a character, so that time was no hesitation.
	AttemptPawn = Pawn;
	LostSeconds = -1;
}

/** Says when the player lost the character, and whether there was a moment without one. A look once per frame cannot tell. */
void ULudicBridgeSubsystem::OnPawnChanged(APawn* OldPawn, APawn* NewPawn)
{
	if (!IsCharacter(NewPawn)) { if (!AttemptPawn.IsExplicitlyNull()) { NoteLoss(); } }
	else if (IsCharacter(OldPawn)) { LostSeconds = -1; } // Unreal also reports leaving the old one when the player goes straight to another.
}

void ULudicBridgeSubsystem::NoteLoss()
{
	if (LostSeconds >= 0) { return; }
	LostSeconds = FPlatformTime::Seconds();
	if (const UWorld* World = GetGameInstance()->GetWorld(); World && bInActivePlay) { NewSince = World->GetTimeSeconds(); }
	LossJson = EventJson(TEXT("attempt_fail"), TEXT(",\"cause\":\"character_lost\""));
	// The picture shows the moment of the loss. Whether it was a failure is clear only later.
	ForgetMoment(LossMoment);
	LossMoment = bInActivePlay && !bAsking ? TakeMoment(TEXT("fail"), NowMs(), false) : 0;
}

/** Can run long after the loss, when the player gets a new character. The failure still has the time of the loss. */
void ULudicBridgeSubsystem::FailLostAttempt()
{
	if (!bInActivePlay) { return; }
	NoteForRun(TEXT("attempt_fail"));
	bInActivePlay = false;
	LastEndSeconds = LostSeconds;
	Record(LossJson);
	KeepMoment(LossMoment);
	LossMoment = 0;
}

FString ULudicBridgeSubsystem::GetTuningPath() const
{
	return FPaths::ConvertRelativePathToFull(FPaths::ProjectContentDir() / LudicFolder / TEXT("ludic.tuning.json"));
}

bool ULudicBridgeSubsystem::LoadTuning()
{
	if (IsRelease()) { return false; }
	NextReloadCheck = FPlatformTime::Seconds() + FMath::Max(ReloadCheckSeconds, 0.1f);
	FString Raw;
	if (!FFileHelper::LoadFileToString(Raw, *GetTuningPath(), FFileHelper::EHashOptions::None, FILEREAD_Silent))
	{
		// Another program may be saving the file right now. The next check tries again.
		if (!bHasTuning && !bWarnedNoFile) { UE_LOG(LogLudic, Warning, TEXT("No tuning loaded, so the game uses its built-in values. Looked for %s"), *GetTuningPath()); }
		bWarnedNoFile = true;
		return false;
	}
	if (IsSame(Raw, LastRaw)) { return false; }
	LastRaw = Raw;

	FLudicTuning Next;
	FString Error;
	if (!FLudicTuning::Parse(Raw, Next, Error))
	{
		UE_LOG(LogLudic, Warning, TEXT("Ignored ludic.tuning.json and kept the previous values. %s"), *Error);
		return false;
	}

	// Editing a value must not move the tester to another variant, but choosing one in Studio must.
	const bool bFileChose = !bHasTuning || !IsSame(Tuning.ActiveVariant, Next.ActiveVariant);
	const FString Variant = bFileChose || !Next.HasVariant(ActiveVariant) ? Next.ActiveVariant : ActiveVariant;
	const bool bWasLoaded = bHasTuning;
	const bool bOtherVariant = !IsSame(Variant, ActiveVariant);
	const TLudicNames<double> Before = Values;
	Tuning = MoveTemp(Next);
	bHasTuning = true;
	if (bWasLoaded && bOtherVariant) { NoteChanges(); }
	SetVariant(Variant);
	if (bWasLoaded && bOtherVariant) { TrackEvent(TEXT("variant_switch"), { { TEXT("by"), TEXT("file") } }); }
	else if (bWasLoaded)
	{
		// Somebody edited the file while the game runs.
		for (const TPair<FString, double>& Old : Before)
		{
			const double* Now = Values.Find(Old.Key);
			if (!Now || *Now != Old.Value) { NoteChange(Old.Key, Old.Value, TEXT("file")); }
		}
		for (const TPair<FString, double>& New : Values) { if (!Before.Contains(New.Key)) { NoteChange(New.Key, TOptional<double>(), TEXT("file")); } }
	}
	UE_LOG(LogLudic, Display, TEXT("Loaded %s (variant %s, %d values)"), *GetTuningPath(), *ActiveVariant, Values.Num());
	return true;
}

void ULudicBridgeSubsystem::SetVariant(const FString& Variant)
{
	ActiveVariant = Variant;
	Values = Tuning.Resolve(Variant);
	NoteTuning();
}

bool ULudicBridgeSubsystem::ApplyVariant(const FString& Variant) { return SwitchVariant(Variant, TEXT("game")); }

/** By says where the change comes from: the "overlay" (the keys 1, 2 and 3), the "file", or the "game" itself. */
bool ULudicBridgeSubsystem::SwitchVariant(const FString& Variant, const TCHAR* By)
{
	if (IsRelease()) { return IsSame(Variant, ActiveVariant); }
	if (!bHasTuning || !Tuning.HasVariant(Variant))
	{
		UE_LOG(LogLudic, Warning, TEXT("ludic.tuning.json has no variant \"%s\"."), *Variant);
		return false;
	}
	NoteChanges();
	SetVariant(Variant);
	TrackEvent(TEXT("variant_switch"), { { TEXT("by"), By } });
	return true;
}

void ULudicBridgeSubsystem::SetParam(const FString& Key, float Value)
{
	if (IsRelease()) { return; }
	if (!FMath::IsFinite(Value))
	{
		UE_LOG(LogLudic, Warning, TEXT("Ignored a new value for \"%s\", because it is not a number."), *Key);
		return;
	}
	const FLudicTuning::FParam* P = Tuning.Params.Find(Key);
	const double Clamped = P ? FMath::Clamp<double>(Value, P->Min, P->Max) : Value;
	const double* Old = Values.Find(Key);
	if (Old && *Old == Clamped) { return; }
	NoteChange(Key, Old ? TOptional<double>(*Old) : TOptional<double>(), TEXT("game"));
	Values.Add(Key, Clamped);
	NoteTuning();
}

/** Keeps the value from before the first of a row of changes, because a slider or a script can pass many values on its way. */
void ULudicBridgeSubsystem::NoteChange(const FString& Key, TOptional<double> From, const TCHAR* By)
{
	if (!IsRecording()) { return; }
	TLudicNames<TOptional<double>>& Keys = Changes.FindOrAdd(FString(By));
	if (!Keys.Contains(Key)) { Keys.Add(Key, From); }
	ChangesDue = FPlatformTime::Seconds() + 0.4;
}

/** Records the changes that are still changes, one event for each source. */
void ULudicBridgeSubsystem::NoteChanges()
{
	ChangesDue = 0;
	const TMap<FString, TLudicNames<TOptional<double>>> Noted = MoveTemp(Changes);
	Changes.Reset();
	for (const TPair<FString, TLudicNames<TOptional<double>>>& Source : Noted)
	{
		TArray<FString> Parts;
		for (const TPair<FString, TOptional<double>>& Change : Source.Value)
		{
			const double* Now = Values.Find(Change.Key);
			const TOptional<double> To = Now ? TOptional<double>(*Now) : TOptional<double>();
			if (To == Change.Value) { continue; }
			Parts.Add(Quote(Change.Key) + TEXT(":{\"from\":") + NumberJson(Change.Value) + TEXT(",\"to\":") + NumberJson(To) + TEXT("}"));
		}
		if (!Parts.IsEmpty()) { Record(EventJson(TEXT("tuning_change"), TEXT(",\"changed\":{") + FString::Join(Parts, TEXT(",")) + TEXT("},\"by\":") + Quote(Source.Key))); }
	}
}

float ULudicBridgeSubsystem::GetParam(const FString& Key, float Fallback) const
{
	const double* Value = Values.Find(Key);
	return Value ? static_cast<float>(*Value) : Fallback;
}

/** Keeps the values each part of the session was played with, so old results can be told from new ones. */
void ULudicBridgeSubsystem::NoteTuning()
{
	Revision++;
	// Dragging a slider makes many steps. Only values that something happened with are kept.
	if (!Tunings.IsEmpty() && Tunings.Last().FromEvent == Events.Num()) { Tunings.Pop(); }
	SentTunings = FMath::Min(SentTunings, Tunings.Num());
	Tunings.Add({ Events.Num(), FString::Printf(TEXT("{\"t_ms\":%d,\"variant\":%s,\"values\":%s}"), NowMs(), *Quote(ActiveVariant), *ValuesJson()) });
	OnTuningChanged.Broadcast();
}

FString ULudicBridgeSubsystem::ValuesJson() const
{
	TArray<FString> Parts;
	for (const TPair<FString, double>& V : Values) { Parts.Add(Quote(V.Key) + FString::Printf(TEXT(":%.9g"), V.Value)); }
	return TEXT("{") + FString::Join(Parts, TEXT(",")) + TEXT("}");
}

void ULudicBridgeSubsystem::ApplyToPawn(APawn* Pawn)
{
	if (!Pawn) { return; }
	const bool bIsPlayer = Pawn->IsPlayerControlled();
	if (bIsPlayer)
	{
		AppliedPawn = Pawn;
		AppliedRevision = Revision;
	}
	const auto Set = [this](const TCHAR* Key, float& Target)
	{
		if (const double* Value = Values.Find(Key)) { Target = static_cast<float>(*Value); }
	};

	if (const ACharacter* Character = Cast<ACharacter>(Pawn))
	{
		UCharacterMovementComponent* Move = Character->GetCharacterMovement();
		Set(TEXT("moveSpeed"), Move->MaxWalkSpeed);
		Set(TEXT("acceleration"), Move->MaxAcceleration);
		Set(TEXT("deceleration"), Move->BrakingDecelerationWalking);
		Set(TEXT("jumpVelocity"), Move->JumpZVelocity);
		Set(TEXT("airControl"), Move->AirControl);
		// The file says gravity in cm/s^2. Unreal stores a multiple of the world's gravity.
		const float WorldGravity = FMath::Abs(Pawn->GetWorld()->GetGravityZ());
		if (HasParam(TEXT("gravity")) && WorldGravity > 0) { Move->GravityScale = GetParam(TEXT("gravity")) / WorldGravity; }
	}
	if (USpringArmComponent* Arm = Pawn->FindComponentByClass<USpringArmComponent>())
	{
		Set(TEXT("cameraArmLength"), Arm->TargetArmLength);
		if (HasParam(TEXT("cameraLagSpeed")))
		{
			Arm->CameraLagSpeed = GetParam(TEXT("cameraLagSpeed"));
			Arm->bEnableCameraLag = Arm->CameraLagSpeed > 0;
		}
	}
	if (UCameraComponent* Camera = Pawn->FindComponentByClass<UCameraComponent>())
	{
		if (HasParam(TEXT("fieldOfView"))) { Camera->SetFieldOfView(GetParam(TEXT("fieldOfView"))); }
	}
	if (bIsPlayer) { ApplyLook(Cast<APlayerController>(Pawn->GetController())); }
}

void ULudicBridgeSubsystem::ApplyLook(APlayerController* PC)
{
	// Epic's templates turn through AddControllerYawInput, which multiplies by this scale.
	// The scale is marked as old, but nothing newer can be set from outside a project's own input assets.
	if (!PC || !HasParam(TEXT("lookSensitivity"))) { return; }
	if (!GetDefault<UInputSettings>()->bEnableLegacyInputScales)
	{
		UE_LOG(LogLudic, Warning, TEXT("lookSensitivity does nothing, because bEnableLegacyInputScales is off in this project's input settings."));
		return;
	}
	PRAGMA_DISABLE_DEPRECATION_WARNINGS
	if (PC != LookController.Get())
	{
		LookController = PC;
		OwnYawScale = PC->GetDeprecatedInputYawScale();
		OwnPitchScale = PC->GetDeprecatedInputPitchScale();
	}
	PC->SetDeprecatedInputYawScale(OwnYawScale * GetParam(TEXT("lookSensitivity")));
	PC->SetDeprecatedInputPitchScale(OwnPitchScale * GetParam(TEXT("lookSensitivity")));
	PRAGMA_ENABLE_DEPRECATION_WARNINGS
}

void ULudicBridgeSubsystem::MarkAsBot()
{
	bIsBot = true;
	const bool bWasAsking = bAsking;
	ClosePrompt();
	if (bWasAsking) { StartAfterAnswer(); }
}

void ULudicBridgeSubsystem::AskTester()
{
	if (IsRelease() || bIsBot || bRefused || !ConfirmedAt.IsEmpty()) { return; }
	bAsking = true; // Tick shows it as soon as there is a window and a player.
	if (bInActivePlay)
	{
		// The attempt starts again with the answer. Ludic does that, not the player.
		bStartAfterAnswer = true;
		DeferredReason = TEXT("auto");
	}
	bInActivePlay = false;
}

/** The game goes on behind the question, but what happens there says nothing about the tester. */
void ULudicBridgeSubsystem::StartAfterAnswer()
{
	LastEndSeconds = -1;
	if (bStartAfterAnswer && LostSeconds < 0) { TrackEvent(TEXT("attempt_start"), { { TEXT("reason"), DeferredReason } }); }
}

void ULudicBridgeSubsystem::ShowPrompt()
{
	UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient();
	APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	if (!Viewport || !PC || !PC->GetWorld()->HasBegunPlay()) { return; }

	// The game may take the keys and mouse after this opened, or open another level, which removes the question.
	// The lock mode does nothing while the mouse is not captured. It marks our own "input off", because a menu asks for nearly the same.
	const EMouseLockMode OurMark = EMouseLockMode::LockOnCapture;
	const bool bIsOpen = Prompt && Prompt->IsParentValid();
	const bool bIsOurs = Prompt && Viewport->IgnoreInput() && Viewport->GetMouseCaptureMode() == EMouseCaptureMode::NoCapture && Viewport->GetMouseLockMode() == OurMark;
	if (bIsOpen && bIsOurs && PromptController == PC) { return; }

	if (!bIsOurs) // Never save our own "input off" as what the game wants back.
	{
		CaptureBefore = static_cast<uint8>(Viewport->GetMouseCaptureMode());
		LockBefore = static_cast<uint8>(Viewport->GetMouseLockMode());
		bHidCursorBefore = Viewport->HideCursorDuringCapture();
		bIgnoredInputBefore = Viewport->IgnoreInput();
		FocusBefore = Prompt && Prompt->HasFocusedDescendants() ? nullptr : FSlateApplication::Get().GetKeyboardFocusedWidget();
	}
	PromptController = PC;
	if (!bIsOpen)
	{
		SAssignNew(Prompt, SLudicTesterPrompt)
			.Known(LudicPlayer::FKnown::Read(PlayerFile()))
			.OnAnswer(FLudicTesterAnswer::CreateUObject(this, &ULudicBridgeSubsystem::AnswerPrompt))
			.Status(TAttribute<FText>::CreateWeakLambda(this, [this] { return FText::FromString(GetConnectionText()); }));
		Viewport->AddViewportWidgetContent(Prompt.ToSharedRef(), 10000);
	}
	PC->FlushPressedKeys();
	PC->SetInputMode(FInputModeUIOnly().SetWidgetToFocus(Prompt).SetLockMouseToViewportBehavior(OurMark));
}

void ULudicBridgeSubsystem::ClosePrompt()
{
	bAsking = false;
	if (!Prompt) { return; }
	UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient();
	APlayerController* PC = PromptController.Get();
	if (Viewport)
	{
		Viewport->RemoveViewportWidgetContent(Prompt.ToSharedRef());
		if (PC)
		{
			// Gives the game its keys and mouse back the way it had them, or the way it asked for while the question was open.
			const EMouseCaptureMode Capture = static_cast<EMouseCaptureMode>(CaptureBefore);
			if (Capture == EMouseCaptureMode::CapturePermanently || Capture == EMouseCaptureMode::CapturePermanently_IncludingInitialMouseDown) { PC->SetInputMode(FInputModeGameOnly()); }
			else if (bIgnoredInputBefore) { PC->SetInputMode(FInputModeUIOnly()); }
			else { PC->SetInputMode(FInputModeGameAndUI()); }
			Viewport->SetMouseCaptureMode(Capture);
			Viewport->SetMouseLockMode(static_cast<EMouseLockMode>(LockBefore));
			Viewport->SetHideCursorDuringCapture(bHidCursorBefore);
			Viewport->SetIgnoreInput(bIgnoredInputBefore);
			FSlateApplication::Get().SetAllUserFocusToGameViewport();
			if (const TSharedPtr<SWidget> Menu = FocusBefore.Pin()) { FSlateApplication::Get().SetAllUserFocus(Menu); }
		}
	}
	Prompt.Reset();
}

/** No code means "Do not record my play". */
void ULudicBridgeSubsystem::AnswerPrompt(const FString& Code, const FString& Prompted)
{
	ClosePrompt();
	LastInputSeconds = FPlatformTime::Seconds();
	if (Code.IsEmpty()) { return RefusePlayData(); }
	ConfirmPlayer(Code, Prompted);
	TrackEvent(TEXT("tester_prompt_closed"), {});
	StartAfterAnswer();
}

/** Stops recording for this run and deletes what it recorded: here, in this run's playtest file, and in Studio. */
void ULudicBridgeSubsystem::RefusePlayData()
{
	bRefused = true;
	bStartAfterAnswer = bInActivePlay = false;
	StopWaitingForScreenshot();
	Events.Reset();
	Tunings.Reset();
	Pictures.Reset();
	WaitingForScreen.Reset();
	Unsure.Reset();
	Wanted.Reset();
	Changes.Reset();
	ChangesDue = 0;
	SentEvents = SentTunings = 0;
	LossMoment = 0;
	IFileManager::Get().Delete(*PlaytestFile(), false, false, true);
	bForgetDue = bSyncToStudio && bHasSent;
	NextSend = 0;
	RetrySeconds = 1;
	UE_LOG(LogLudic, Display, TEXT("The player chose not to be recorded, so nothing of this run is kept%s."), bForgetDue ? TEXT(", and Ludic Studio is told to delete what it has") : TEXT(""));
	SendNews();
}

/** Tells Studio to delete this session, until Studio says that it did. */
void ULudicBridgeSubsystem::SendForget()
{
	FString Base = StudioUrl, Token;
	if (StudioUrl.Split(TEXT("?"), &Base, &Token)) { Token = TEXT("?") + Token; }
	const TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
	Request->SetURL(Base / TEXT("api/telemetry") + Token);
	Request->SetVerb(TEXT("POST"));
	Request->SetHeader(TEXT("Content-Type"), TEXT("application/json"));
	Request->SetContentAsString(TEXT("{\"session_id\":") + Quote(SessionId) + TEXT(",\"forget\":true}"));
	Request->SetTimeout(10.f);
	Request->OnProcessRequestComplete().BindWeakLambda(this, [this](FHttpRequestPtr, FHttpResponsePtr Reply, bool)
	{
		bSending = false;
		TSharedPtr<FJsonObject> Answer;
		bool bForgotten = false;
		if (Reply.IsValid() && Reply->GetResponseCode() == EHttpResponseCodes::Ok && FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Reply->GetContentAsString()), Answer) && Answer.IsValid()
			&& Answer->TryGetBoolField(TEXT("forgotten"), bForgotten) && bForgotten)
		{
			bForgetDue = false;
			return SetConnection(TEXT("none"));
		}
		TryLater(TEXT("waiting"), Reply.IsValid() ? FString::Printf(TEXT("Ludic Studio did not delete the play data yet (%d)."), Reply->GetResponseCode()) : FString(TEXT("Ludic Studio is not running, so it could not delete the play data yet.")));
	});
	bSending = true;
	Request->ProcessRequest();
}

FString ULudicBridgeSubsystem::PlayerFile() const { return FPaths::ProjectSavedDir() / LudicFolder / TEXT("player.json"); }

/** Keeps the player's code and counts the days on which they played. Both stay on this computer. */
void ULudicBridgeSubsystem::ConfirmPlayer(const FString& Code, const FString& Prompted)
{
	using namespace LudicPlayer;
	FKnown Player = FKnown::Read(PlayerFile());
	if (!IsSame(Player.Code, Code)) { Player = FKnown{ Code, {} }; } // Somebody else, or the first visit.
	const FString Today = LudicPlayer::Today();
	FString Last;
	for (const FString& Day : Player.Days) { if (Day < Today) { Last = Day; } }
	Player.Days.AddUnique(Today);
	if (!Player.Write(PlayerFile())) { UE_LOG(LogLudic, Warning, TEXT("Could not keep the player's code in %s, so the next visit counts as a new player."), *PlayerFile()); }

	FDateTime LastDate, TodayDate;
	const bool bHasLast = ReadDay(Last, LastDate) && ReadDay(Today, TodayDate);
	TesterName = Code;
	ConfirmedAt = FDateTime::UtcNow().ToIso8601();
	TrackEvent(TEXT("tester_confirmed"), {});
	Record(EventJson(TEXT("visit"), FString::Printf(TEXT(",\"visit\":%d,\"days_since_last\":%s,\"prompted\":%s"), Player.Days.Num(),
		bHasLast ? *FString::FromInt(FMath::RoundToInt32((TodayDate - LastDate).GetTotalDays())) : TEXT("null"), Prompted.IsEmpty() ? TEXT("null") : *Quote(Prompted))));
}

void ULudicBridgeSubsystem::MarkInputActivity()
{
	LastInputSeconds = FPlatformTime::Seconds();
	bHesitationLogged = false;
	if (bInActivePlay && LostSeconds < 0 && !bFirstActionSent)
	{
		bFirstActionSent = true;
		TrackEvent(TEXT("first_action"), {});
	}
}

int32 ULudicBridgeSubsystem::NowMs() const { return FMath::RoundToInt32((FPlatformTime::Seconds() - StartSeconds) * 1000); }

FString ULudicBridgeSubsystem::GameName() const { return bHasTuning ? Tuning.Game : FString(FApp::GetProjectName()); }

void ULudicBridgeSubsystem::TrackEvent(const FString& Type, const TMap<FString, FString>& Data)
{
	NoteForRun(Type);
	const double Now = FPlatformTime::Seconds();
	const bool bIsStart = IsSame(Type, TEXT("attempt_start"));
	const FString Reason = bIsStart ? ReasonFor(Data) : FString();
	if (bAsking && Type.StartsWith(TEXT("attempt_"), ESearchCase::CaseSensitive))
	{
		bStartAfterAnswer = bIsStart;
		if (bIsStart) { DeferredReason = Reason; }
		return;
	}
	FString More;
	if (bIsStart)
	{
		NoteChanges(); // Values that changed before it belong to the attempt before.
		More = TEXT(",\"reason\":") + Quote(Reason) + TEXT(",\"values\":") + ValuesJson();
		AttemptCount++;
		bStartAfterAnswer = false;
		if (LostSeconds >= 0) { FailLostAttempt(); }
		bInActivePlay = true;
		bFirstActionSent = false;
		bHesitationLogged = false;
		LastInputSeconds = Now;
		if (LastEndSeconds >= 0) { Record(EventJson(TEXT("retry_start"), FString::Printf(TEXT(",\"retry_delay_ms\":%d"), FMath::RoundToInt32((Now - LastEndSeconds) * 1000)))); }
		LastEndSeconds = -1; // A later start is no retry of this one.
		// The character that the player gets next belongs to this attempt.
		AttemptPawn.Reset();
		LostSeconds = -1;
	}
	else if (IsSame(Type, TEXT("attempt_fail")) || IsSame(Type, TEXT("attempt_win")))
	{
		bInActivePlay = false;
		LastEndSeconds = Now;
		if (const UWorld* World = GetGameInstance()->GetWorld()) { NewSince = World->GetTimeSeconds(); }
	}

	for (const TPair<FString, FString>& D : Data)
	{
		const bool bIsOwn = IsSame(D.Key, TEXT("type")) || IsSame(D.Key, TEXT("t_ms")) || IsSame(D.Key, TEXT("variant")) || (bIsStart && (IsSame(D.Key, TEXT("reason")) || IsSame(D.Key, TEXT("values"))));
		if (!bIsOwn) { More += TEXT(",") + Quote(D.Key) + TEXT(":") + ToJson(D.Value); }
	}
	const int32 AtMs = NowMs();
	Record(EventJson(Type, More));
	if (IsSame(Type, TEXT("attempt_win"))) { TakeMoment(TEXT("win"), AtMs); }
	if (IsSame(Type, TEXT("attempt_fail"))) { TakeMoment(TEXT("fail"), AtMs); }
}

void ULudicBridgeSubsystem::NotePlayerRestart() { NextReason = TEXT("player"); }

/** What the game said, or else what Ludic knows. Never "player" without a word from the game. */
FString ULudicBridgeSubsystem::ReasonFor(const TMap<FString, FString>& Data)
{
	FString Reason = Run.IsValid() ? TEXT("program") : !NextReason.IsEmpty() ? NextReason : AttemptCount == 0 ? TEXT("first") : TEXT("unknown");
	if (const FString* Given = Data.Find(TEXT("reason")))
	{
		for (const TCHAR* Known : Reasons) { if (IsSame(*Given, Known)) { Reason = *Given; } }
	}
	NextReason.Reset();
	return Reason;
}

FString ULudicBridgeSubsystem::EventJson(const FString& Type, const FString& MoreJson) const
{
	return FString::Printf(TEXT("{\"type\":%s,\"t_ms\":%d,\"variant\":%s%s}"), *Quote(Type), NowMs(), *Quote(ActiveVariant), *MoreJson);
}

FString ULudicBridgeSubsystem::BuildJson() const
{
	FString AppVersion;
	GConfig->GetString(TEXT("/Script/EngineSettings.GeneralProjectSettings"), TEXT("ProjectVersion"), AppVersion, GGameIni);
	const FEngineVersion& V = FEngineVersion::Current();
	return FString::Printf(TEXT("{\"engine\":%s,\"platform\":%s,\"app_version\":%s,\"live\":%s,\"mode\":%s,\"stamp\":%s}"),
		*Quote(FString::Printf(TEXT("Unreal Engine %d.%d.%d"), V.GetMajor(), V.GetMinor(), V.GetPatch())), *Quote(ANSI_TO_TCHAR(FPlatformProperties::IniPlatformName())),
		*Quote(AppVersion), WITH_EDITOR ? TEXT("true") : TEXT("false"), *Quote(BuiltAs), *Stamp);
}

FString ULudicBridgeSubsystem::TesterJson() const
{
	return FString::Printf(TEXT("\"tester\":%s,\"tester_confirmed_at\":%s"), *Quote(TesterName), ConfirmedAt.IsEmpty() ? TEXT("null") : *Quote(ConfirmedAt));
}

bool ULudicBridgeSubsystem::HasNews() const { return bRefused ? bForgetDue : SentEvents < Events.Num() || !bBuildSent || SentTunings < Tunings.Num() || !Pictures.IsEmpty(); }

/**
 * Sends Studio what it does not have yet, from where Studio's last answer said it stands, so nothing is lost and nothing comes twice.
 * Only one message is on its way at a time.
 */
void ULudicBridgeSubsystem::SendNews()
{
	if (!bSyncToStudio || bClosed || bSending || !HasNews() || FPlatformTime::Seconds() < NextSend) { return; }
	if (bRefused) { return SendForget(); }
	if (!MayKeep()) { return; } // Waits in memory for the tester's answer.
	const int32 From = SentEvents;
	const int32 End = FMath::Min(Events.Num(), From + 200);
	const int32 TuningEnd = Tunings.Num();
	const bool bWithPicture = !Pictures.IsEmpty();
	FString News = FString::Printf(TEXT(",\"from\":%d"), From);
	if (!bBuildSent) { News += TEXT(",\"build\":") + BuildJson(); }
	if (SentTunings < TuningEnd) { News += TEXT(",\"tuning\":[") + FString::JoinBy(MakeArrayView(Tunings).Slice(SentTunings, TuningEnd - SentTunings), TEXT(","), [](const FUsedTuning& T) { return T.Json; }) + TEXT("]"); }
	News += TEXT(",\"events\":[") + FString::Join(MakeArrayView(Events).Slice(From, End - From), TEXT(",")) + TEXT("]");
	if (bWithPicture) { News += TEXT(",\"snapshot\":") + Pictures[0].ToJson(); }

	FString Base = StudioUrl, Token;
	if (StudioUrl.Split(TEXT("?"), &Base, &Token)) { Token = TEXT("?") + Token; }
	const TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
	Request->SetURL(Base / TEXT("api/telemetry") + Token);
	Request->SetVerb(TEXT("POST"));
	Request->SetHeader(TEXT("Content-Type"), TEXT("application/json"));
	Request->SetContentAsString(TEXT("{\"session_id\":") + Quote(SessionId) + TEXT(",\"game\":") + Quote(GameName()) + TEXT(",") + TesterJson() +
		TEXT(",\"source\":") + Quote(GetPlaySource()) + News + TEXT("}"));
	Request->SetTimeout(10.f);
	bHasSent = true;
	Request->OnProcessRequestComplete().BindWeakLambda(this, [this, From, End, TuningEnd, bWithPicture](FHttpRequestPtr, FHttpResponsePtr Reply, bool)
	{
		bSending = false;
		if (bRefused) { return; } // What this answer is about is deleted.
		const int32 Code = Reply.IsValid() ? Reply->GetResponseCode() : 0;
		TSharedPtr<FJsonObject> Answer;
		const bool bIsJson = Reply.IsValid() && FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Reply->GetContentAsString()), Answer) && Answer.IsValid();
		if (Code == EHttpResponseCodes::Ok)
		{
			bool bOk = false;
			if (!bIsJson || !Answer->TryGetBoolField(TEXT("ok"), bOk) || !bOk) { return TryLater(TEXT("waiting"), TEXT("The server at this address is not Ludic Studio.")); }
			RetrySeconds = 1;
			int32 Have = End;
			Answer->TryGetNumberField(TEXT("have"), Have);
			// A picture leaves only when Studio says that it saved it. A Studio from before "snapshot_saved" saves it with the events it takes.
			bool bSaved = true;
			Answer->TryGetBoolField(TEXT("snapshot_saved"), bSaved);
			if (bWithPicture && bSaved && Have >= From && !Pictures.IsEmpty()) { Pictures.RemoveAt(0); }
			SentEvents = FMath::Clamp(Have, 0, Events.Num());
			SentTunings = FMath::Min(TuningEnd, Tunings.Num());
			bBuildSent = true;
			bool bAsks = false;
			// Studio was restarted, or never got the beginning. It needs the build and the values again.
			if ((Answer->TryGetBoolField(TEXT("send_details"), bAsks) && bAsks) || Have < From)
			{
				bBuildSent = false;
				SentTunings = SentEvents == 0 ? 0 : FMath::Max(0, Tunings.Num() - 1);
			}
			SetConnection(TEXT("connected"));
			return;
		}
		FString Refusal;
		if ((Code == 400 || Code == 403 || Code == 413) && bIsJson) { Answer->TryGetStringField(TEXT("error"), Refusal); }
		if (bWithPicture && Code == 413 && !Pictures.IsEmpty() && !Pictures[0].Picture.IsEmpty())
		{
			// Only the picture is too large. The moment and its state still go.
			Pictures[0].Picture.Reset();
			Pictures[0].Problem = TEXT("The picture was too large for Ludic Studio.");
			PicturesLost++;
		}
		if (!Refusal.IsEmpty()) { return TryLater(TEXT("refused"), Refusal); }
		TryLater(TEXT("waiting"), Code ? FString::Printf(TEXT("Ludic Studio answered with error %d."), Code) : FString(TEXT("Ludic Studio is not running.")));
	});
	bSending = true;
	Request->ProcessRequest();
}

/** Nothing is dropped: the next try sends the same again, a little later each time. */
void ULudicBridgeSubsystem::TryLater(const TCHAR* State, const FString& Reason)
{
	SetConnection(State, Reason);
	NextSend = FPlatformTime::Seconds() + RetrySeconds;
	RetrySeconds = FMath::Min(5.0, RetrySeconds * 2);
}

void ULudicBridgeSubsystem::SetConnection(const TCHAR* State, const FString& Reason)
{
	if (IsSame(Connection, State) && IsSame(ConnectionReason, Reason)) { return; }
	Connection = State;
	ConnectionReason = Reason;
	UE_LOG(LogLudic, Display, TEXT("%s"), *GetConnectionText());
}

FString ULudicBridgeSubsystem::GetConnectionText() const
{
	const int32 Waiting = Events.Num() - SentEvents;
	const FString Kept = FString::Printf(TEXT("%d event%s kept here"), Waiting, Waiting == 1 ? TEXT("") : TEXT("s"));
	if (bRefused) { return TEXT("Your play is not recorded. To change this, start the game again."); }
	if (!MayKeep() && bSyncToStudio) { return TEXT("Nothing is sent to Ludic Studio before your answer."); }
	if (IsSame(Connection, TEXT("connected"))) { return TEXT("Connected to Ludic Studio. Play data is saved there."); }
	if (IsSame(Connection, TEXT("connecting"))) { return TEXT("Looking for Ludic Studio ..."); }
	if (IsSame(Connection, TEXT("waiting"))) { return FString::Printf(TEXT("Not connected to Ludic Studio: %s %s, and sent when it runs."), *ConnectionReason, *Kept); }
	if (IsSame(Connection, TEXT("refused"))) { return FString::Printf(TEXT("Ludic Studio refused the play data: %s %s."), *ConnectionReason, *Kept); }
	return bSavePlaytestAtEnd ? TEXT("Not connected to Ludic Studio. Play data is saved in a file when the game ends.") : TEXT("Not connected to Ludic Studio.");
}

/** The game ends now, so this waits a moment for Studio to get the last events. Without Studio it does not wait. */
void ULudicBridgeSubsystem::FinishSending()
{
	NoteErrors();
	ReportFrames();
	NextSend = 0;
	const double Until = FPlatformTime::Seconds() + 3;
	while (bSyncToStudio && (bRefused || MayKeep()) && (bSending || HasNews()) && FPlatformTime::Seconds() < Until)
	{
		if (!bSending && NextSend > FPlatformTime::Seconds()) { break; } // Nobody answers. The playtest file keeps it.
		SendNews();
		FHttpModule::Get().GetHttpManager().Tick(0.01f);
		FPlatformProcess::Sleep(0.01f);
	}
}

FString ULudicBridgeSubsystem::PlaytestFile() const { return FPaths::ProjectSavedDir() / LudicFolder / TEXT("ludic-playtest-") + SessionId + TEXT(".json"); }

FString ULudicBridgeSubsystem::ExportPlaytestBundle(const FString& Tester)
{
	if (IsRelease() || !MayKeep()) { return FString(); }
	NoteErrors();
	ReportFrames();
	NoteChanges();
	const FString Times = FString::Printf(TEXT("\"started_at\":%s,\"ended_at\":%s"), *Quote(StartedAt), *Quote(FDateTime::UtcNow().ToIso8601()));
	const FString Json = TEXT("{\"schema_version\":\"1.2.0\",\"source\":") + Quote(GetPlaySource()) + TEXT(",\"game\":") + Quote(GameName()) + TEXT(",") + Times +
		TEXT(",\"sessions\":[{\"session_id\":") + Quote(SessionId) + TEXT(",") + TesterJson() + TEXT(",") + Times + TEXT(",\"build\":") + BuildJson() +
		TEXT(",\"tuning\":[") + FString::JoinBy(Tunings, TEXT(","), [](const FUsedTuning& T) { return T.Json; }) + TEXT("],\"active_variant\":") + Quote(ActiveVariant) +
		TEXT(",\"events\":[") + FString::Join(Events, TEXT(",")) + TEXT("]}]}\n");

	const FString Path = PlaytestFile();
	if (!FFileHelper::SaveStringToFile(Json, *Path, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))
	{
		UE_LOG(LogLudic, Error, TEXT("Could not write %s"), *Path);
		return FString();
	}
	// On Mac the engine may write somewhere else than the path says, so report where the file really is.
	return IFileManager::Get().ConvertToAbsolutePathForExternalAppForWrite(*Path);
}
