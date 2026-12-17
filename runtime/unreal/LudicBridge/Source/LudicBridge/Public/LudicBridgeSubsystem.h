#pragma once

#include "Containers/Ticker.h"
#include "CoreMinimal.h"
#include "Engine/EngineBaseTypes.h"
#include "InputCoreTypes.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "LudicBridgeSubsystem.generated.h"

class ACharacter;
class APawn;
class APlayerController;
class IImageWrapperModule;
class SLudicTesterPrompt;
class SWidget;
struct FInputKeyEventArgs;
struct FLudicMeasures;
struct FLudicRun;

// A build made by "ludic build --release" is compiled with this. Nothing in the running game can undo that.
#ifndef LUDIC_RELEASE
#define LUDIC_RELEASE 0
#endif
#if LUDIC_RELEASE
#define LUDIC_STUDIO_URL TEXT("")
#else
#define LUDIC_STUDIO_URL TEXT("http://127.0.0.1:4173")
#endif

LUDICBRIDGE_API DECLARE_LOG_CATEGORY_EXTERN(LogLudic, Log, All);

DECLARE_DYNAMIC_MULTICAST_DELEGATE(FLudicTuningChanged);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FLudicDriveInput, const FString&, Action, float, Value);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FLudicDriveDone, bool, bReached, const FString&, StateJson);

/** Unreal treats "Speed" and "speed" as one name. Ludic does not. */
template <typename T>
struct TLudicExactNames : TDefaultMapHashableKeyFuncs<FString, T, false>
{
	static bool Matches(const FString& A, const FString& B) { return A.Equals(B, ESearchCase::CaseSensitive); }
};

template <typename T>
using TLudicNames = TMap<FString, T, FDefaultSetAllocator, TLudicExactNames<T>>;

/** One checked tuning file. */
struct FLudicTuning
{
	struct FParam { double Min = 0, Max = 0, Default = 0; };

	FString Game;
	FString ActiveVariant;
	TLudicNames<FParam> Params;
	TLudicNames<TLudicNames<double>> Variants;

	static bool IsDefault(const FString& Name) { return Name.Equals(TEXT("default"), ESearchCase::CaseSensitive); }
	bool HasVariant(const FString& Name) const { return IsDefault(Name) || Variants.Contains(Name); }
	TLudicNames<double> Resolve(const FString& Variant) const;

	/** Returns false and says why when the text is not a usable tuning file. */
	static LUDICBRIDGE_API bool Parse(const FString& Text, FLudicTuning& Out, FString& OutError);
};

/**
 * Ludic Bridge for Unreal (v2.0.0). Get it in Blueprint with "Get LudicBridgeSubsystem".
 * Loads Content/Ludic/ludic.tuning.json and reloads it when it changes, puts known values onto the player's character,
 * tracks play events, detects hesitation, and saves playtest files. Each running game has its own, and it follows that game's first local player.
 * Settings go in Config/DefaultGame.ini under [/Script/LudicBridge.LudicBridgeSubsystem].
 */
UCLASS(Config = Game)
class LUDICBRIDGE_API ULudicBridgeSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	virtual void Deinitialize() override;

	/** Runs after tuning loads, reloads, or switches variant. */
	UPROPERTY(BlueprintAssignable, Category = "Ludic")
	FLudicTuningChanged OnTuningChanged;

	UFUNCTION(BlueprintPure, Category = "Ludic")
	float GetParam(const FString& Key, float Fallback = 0.f) const;

	UFUNCTION(BlueprintPure, Category = "Ludic")
	bool HasParam(const FString& Key) const { return Values.Contains(Key); }

	/** Changes one value until the next reload or variant switch, inside the parameter's limits. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void SetParam(const FString& Key, float Value);

	/** Switches variant. Returns false, and changes nothing, when the tuning file has no such variant. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	bool ApplyVariant(const FString& Variant);

	/** Reads the tuning file. Returns true when its contents changed and were accepted. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	bool LoadTuning();

	/** Puts the movement and camera values from the file onto a character. Anything the file leaves out stays as it is. The player's own pawn gets this by itself. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void ApplyToPawn(APawn* Pawn);

	/**
	 * Records something that happened, such as "attempt_start", "attempt_fail" or "attempt_win". Data that looks like a number is saved as one.
	 * An attempt_start may have a "reason": "player" when the player chose to start again. Ludic adds the reason otherwise, and the values in use.
	 */
	UFUNCTION(BlueprintCallable, Category = "Ludic", meta = (AutoCreateRefTerm = "Data"))
	void TrackEvent(const FString& Type, const TMap<FString, FString>& Data);
	void TrackEvent(const TCHAR* Type) { TrackEvent(FString(Type), TMap<FString, FString>()); }
	void TrackEvent(const ANSICHAR* Type) { TrackEvent(FString(Type), TMap<FString, FString>()); }

	/**
	 * Call this when the player chose to start again, such as with a restart key or a "Play again" button, before the game starts the new attempt.
	 * That attempt then counts as the player's own choice. Without this, a new attempt says "unknown", or "auto" when Ludic brought the character back.
	 */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void NotePlayerRestart();

	/** Call this when the player did something that no key, mouse button or gamepad button shows, such as a touch. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void MarkInputActivity();

	/**
	 * Saves the session so far and returns the full path, or nothing when it could not be written. A session has one file. It counts as human only if the tester confirmed it.
	 * Tester is no longer used: play data holds no names, only the ID that the player gets when they confirm.
	 */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	FString ExportPlaytestBundle(const FString& Tester = TEXT(""));

	/** Shows the question "Who is playing?" with what is recorded. Only an answer given there makes the session human. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void AskTester();

	/** Call this when a program plays the game. It cannot be undone for this session. */
	UFUNCTION(BlueprintCallable, Category = "Ludic")
	void MarkAsBot();

	/** True while the question is on screen. The player's own input is off until it is answered. */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	bool IsAskingTester() const { return bAsking; }

	/** "human" only after the tester confirmed it, "bot" when a program plays, otherwise "unverified". */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	FString GetPlaySource() const { return bIsBot ? TEXT("bot") : ConfirmedAt.IsEmpty() ? TEXT("unverified") : TEXT("human"); }

	UFUNCTION(BlueprintPure, Category = "Ludic")
	FString GetActiveVariant() const { return ActiveVariant; }

	/** The ID that play data names the player by, such as "P-7K3QX9", once they confirmed. It is made up, and kept on this computer for this game. */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	FString GetTesterId() const { return ConfirmedAt.IsEmpty() ? FString() : TesterName; }

	/** Whether play data reaches Ludic Studio, in the words that the question to the tester shows. */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	FString GetConnectionText() const;

	/** True in a build for players. Use it to hide your own cheats and test menus too. */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	static bool IsRelease() { return LUDIC_RELEASE != 0; }

	/**
	 * Says what matters to the outcome, such as a score or a level. A program that plays the game reads it. Leave clocks out, because Ludic adds them.
	 * A game that never calls this gets the place and speed of the player's character.
	 */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive")
	void SetStateValue(const FString& Name, const FString& Value);

	/** The state as JSON, with the frame, the time and the seed. */
	UFUNCTION(BlueprintPure, Category = "Ludic|Drive")
	FString GetStateJson() const;

	/** Stops game time and lets it go on. Like all calls here that play the game, this makes the session a bot's. */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive")
	void PauseGame();
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive")
	void ResumeGame();

	/** Runs exactly this many steps of 1/60 s with these inputs held, then pauses. OnDriveDone says when. */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive", meta = (AutoCreateRefTerm = "Inputs"))
	void StepGame(int32 Frames, const TMap<FString, float>& Inputs);

	/** Steps as fast as possible until the game reports this event: "win", "fail" or any other name. */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive", meta = (AutoCreateRefTerm = "Inputs"))
	void RunUntil(const FString& Event, int32 MaxFrames, const TMap<FString, float>& Inputs);

	/** Opens the level again and pauses. FMath's random numbers start from this seed. */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive")
	void ResetGame(int32 NewSeed);

	/** Plays a drive file as fast as possible and writes the result. Returns false when the file cannot be played. */
	UFUNCTION(BlueprintCallable, Category = "Ludic|Drive")
	bool DriveFile(const FString& File, const FString& ResultFile);

	/** Runs when an input of a drive file changes. "move", "forward", "jump", "look_yaw" and "look_pitch" reach any Character without this. */
	UPROPERTY(BlueprintAssignable, Category = "Ludic|Drive")
	FLudicDriveInput OnDriveInput;

	UPROPERTY(BlueprintAssignable, Category = "Ludic|Drive")
	FLudicDriveDone OnDriveDone;

	/** The tuning file as a full path on this computer. */
	UFUNCTION(BlueprintPure, Category = "Ludic")
	FString GetTuningPath() const;

	/** Sends events to Studio while the game runs. Starting the game with -LudicStudio=http://127.0.0.1:4173 turns this on too. */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	bool bSyncToStudio = false;

	/** Where Studio listens. For a Studio on another computer, add ?token=<its token>. In the .ini file it needs quotation marks, because Unreal takes // for the start of a comment. */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	FString StudioUrl = LUDIC_STUDIO_URL;

	/**
	 * Asks at the start who is playing. Turn this off for players who are not testers.
	 * A game with a start menu turns it off too and calls AskTester() when play begins, so the question does not cover the menu.
	 */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	bool bAskTester = true;

	/** Lets the keys 1, 2 and 3 switch to variant A, B and C. Off by default, because many games use these keys. */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	bool bVariantKeys = false;

	/**
	 * Counts each new player character as an attempt, and losing it as a failed one: it is removed, such as by a fall out of the level,
	 * or the player leaves it and later gets a newly made one. Moving to a character that was already there, or to another level, goes on with the same attempt.
	 * If a removed character does not come back, this brings it back after "retryDelayMs" from the tuning file.
	 * The game still has to report its own wins, and a failure after which it reloads the level or uses the same character again.
	 */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	bool bTrackAttempts = false;

	/** Saves a playtest file in Saved/Ludic when the game ends. With bSyncToStudio, a file is also saved when Studio did not get everything. */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	bool bSavePlaytestAtEnd = false;

	/** How often to look for a changed tuning file. 0 turns this off. */
	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	float ReloadCheckSeconds = 0.5f;

	UPROPERTY(Config, BlueprintReadWrite, Category = "Ludic")
	float HesitationSeconds = 3.f;

private:
	bool Tick(float DeltaSeconds);
	void OnKey(const FInputKeyEventArgs& Key);
	void FollowAttempts(APlayerController* PC);
	void NoteLoss();
	void FailLostAttempt();
	UFUNCTION()
	void OnPawnChanged(APawn* OldPawn, APawn* NewPawn);
	void ApplyLook(APlayerController* PC);
	void SetVariant(const FString& Variant);
	void NoteTuning();
	FString ValuesJson() const;
	void NoteChange(const FString& Key, TOptional<double> From, const TCHAR* By);
	void NoteChanges();
	FString ReasonFor(const TMap<FString, FString>& Data);
	FString EventJson(const FString& Type, const FString& MoreJson) const;
	void SendNews();
	bool HasNews() const;
	void TryLater(const TCHAR* State, const FString& Reason);
	void SetConnection(const TCHAR* State, const FString& Reason = FString());
	void FinishSending();
	FString PlayerFile() const;
	void ConfirmPlayer(const FString& Code, const FString& Prompted);
	bool SwitchVariant(const FString& Variant, const TCHAR* By);
	void ShowPrompt();
	void ClosePrompt();
	void StartAfterAnswer();
	void AnswerPrompt(const FString& Code, const FString& Prompted);

	// Pictures of important moments, in LudicMoments.cpp.
	int32 TakeMoment(const TCHAR* Label, int32 AtMs, bool bIsSure = true);
	void KeepMoment(int32 Id);
	void ForgetMoment(int32 Id);
	void OnScreenshot(int32 Width, int32 Height, const TArray<FColor>& Colors);
	void OnHdrScreenshot(int32 Width, int32 Height, const TArray<FLinearColor>& Colors);
	void OnScreenshotDone();
	void StopWaitingForScreenshot();
	int32 NowMs() const;
	FString GameName() const;
	FString BuildJson() const;
	FString TesterJson() const;

	// In LudicDrive.cpp.
	bool StartDriving();
	void StartRun(const TSharedRef<FLudicRun>& Next);
	void FinishRun();
	void SetWorldPaused(bool bPause);
	void ApplyInputs();
	ACharacter* GetPlayerCharacter() const;
	TArray<TPair<FString, FString>> GameState() const;
	TArray<TPair<FString, FString>> StateValues(int32 AtFrame) const;
	void NoteForRun(const FString& Event);
	void OnLevelLoads(const FString& Name);
	void OnLevelLoaded(UWorld* World);
	void OnWorldTickStarts(UWorld* World, ELevelTick Kind, float DeltaSeconds);
	void OnWorldTickEnds(UWorld* World, ELevelTick Kind, float DeltaSeconds);
	void StartMeasuring();
	void StopMeasuring();
	void Measure();
	void NoteErrors();
	void ReportFrames();
	void NotePress();
	void NoteInputDelay();
	void PlayFromCommandLine();
	void WriteResult(const FLudicRun* Played, const FString& File, bool bPlayed);

	/** A release records nothing, except in the copy that "ludic build" measures. Nor does a run whose player said no. */
	bool IsRecording() const { return (!IsRelease() || bIsCapture) && !bRefused; }
	/** Whether play data may leave memory: to Studio or into a file. A packaged test version waits for the tester's answer. */
	bool MayKeep() const { return !bRefused && (!bAsksFirst || bIsBot || !ConfirmedAt.IsEmpty()); }
	void RefusePlayData();
	void SendForget();
	FString PlaytestFile() const;
	void Record(const FString& Json) { if (IsRecording()) { Events.Add(Json); } }
	void UseStamp(const FString& Raw);

	TSharedPtr<FLudicRun> Run;
	TSharedPtr<FLudicMeasures> Measures;
	bool bIsCapture = false;
	bool bDriverPaused = false;
	int32 Seed = 42;
	int32 Frame = 0;
	bool bInGameStep = false;
	double GameSeconds = 0;
	TMap<FString, float> HeldInputs;
	TArray<TPair<FString, FString>> OwnState;
	bool bFixedStepBefore = false;
	double FixedDeltaBefore = 0;
	bool bIgnoredInputBeforeRun = false;
	enum class ECommandLine : uint8 { NotRead, Waiting, Watching, Done };
	ECommandLine CommandLine = ECommandLine::NotRead;
	FString CommandLinePlan;
	FString CommandLineResult;
	int32 WaitedTicks = 0;
	double WatchUntil = 0;
	double LoadMs = 0;
	FDelegateHandle TickStartHandle, TickEndHandle, LoadHandle, LoadedHandle;

	TLudicNames<double> Values;
	FLudicTuning Tuning;
	bool bHasTuning = false;
	bool bWarnedNoFile = false;
	FString LastRaw;
	FString ActiveVariant = TEXT("default");
	double NextReloadCheck = 0;
	int32 Revision = 0;
	int32 AppliedRevision = -1;

	TWeakObjectPtr<APawn> AppliedPawn;

	// Nothing in AttemptPawn means that the player had no character in this level yet.
	TWeakObjectPtr<APlayerController> AttemptController;
	TWeakObjectPtr<UWorld> AttemptWorld;
	TWeakObjectPtr<APawn> AttemptPawn;
	double LostSeconds = -1; // When the player lost the character, or -1 while there is one.
	FString LossJson;
	double NewSince = 0; // When the last attempt ended or the character was lost, in the level's own time. A character made later is a new one.

	TWeakObjectPtr<APlayerController> LookController;
	float OwnYawScale = 1;
	float OwnPitchScale = 1;

	struct FUsedTuning
	{
		int32 FromEvent;
		FString Json;
	};
	TArray<FString> Events;
	TArray<FUsedTuning> Tunings;

	// Values that somebody changed, kept back for a moment, because a value can pass through many on its way. For each "by", the value before.
	TMap<FString, TLudicNames<TOptional<double>>> Changes;
	double ChangesDue = 0;

	// Why the next attempt starts, when Ludic or the player knows it.
	FString NextReason;
	FString DeferredReason;
	int32 AttemptCount = 0;

	// How much Studio has already. The rest waits in the lists above, which the playtest file needs anyway.
	int32 SentEvents = 0;
	int32 SentTunings = 0;
	bool bBuildSent = false;
	bool bSending = false;
	bool bClosed = false;
	bool bAsksFirst = false; // A packaged test version, played by a person, keeps nothing before the answer.
	bool bRefused = false; // The player chose "Do not record my play".
	bool bHasSent = false; // Studio may hold something of this session.
	bool bForgetDue = false; // Studio still has to be told to delete this session.
	double NextSend = 0;
	double RetrySeconds = 1;
	FString Connection = TEXT("none");
	FString ConnectionReason;

	// Pictures and states of wins, failures and hesitations, as the JSON of a snapshot. Only while Studio is connected.
	struct FMoment
	{
		int32 Id;
		FString Json; // Everything but the picture.
	};
	struct FDoneMoment
	{
		FString Json; // Everything but the picture.
		FString Picture; // A data URL, or nothing.
		FString Problem; // Why there is no picture.
		FString ToJson() const;
	};
	void FinishMoments(const TArray<FMoment>& Done, const FString& Picture, const FString& Problem);
	void QueuePicture(const FDoneMoment& Moment);
	TArray<FDoneMoment> Pictures; // Ready to send, oldest first.
	TArray<FMoment> WaitingForScreen;
	TMap<int32, FDoneMoment> Unsure; // Done, but kept back until the failure is certain.
	TSet<int32> Wanted;
	int32 NextMomentId = 1;
	int32 LossMoment = 0;
	int32 PicturesLost = 0;
	bool bShotRequested = false;
	FDelegateHandle ShotHandle, HdrShotHandle, ShotDoneHandle;
	IImageWrapperModule* Images = nullptr;

	FString Stamp = TEXT("null");
	FString SessionId;
	FString StartedAt;
	double StartSeconds = 0;
	double LastInputSeconds = 0;
	double LastEndSeconds = -1;
	bool bInActivePlay = false;
	bool bFirstActionSent = false;
	bool bHesitationLogged = false;
	TSet<FKey> HeldKeys;
	bool bStartAfterAnswer = false; // Nobody plays while the question is open, so the attempt starts with the answer.

	bool bIsBot = false;
	FString TesterName = TEXT("unconfirmed-player");
	FString ConfirmedAt;
	bool bAsking = false;
	TSharedPtr<SLudicTesterPrompt> Prompt;
	TWeakObjectPtr<APlayerController> PromptController;
	TWeakPtr<SWidget> FocusBefore;
	uint8 CaptureBefore = 0;
	uint8 LockBefore = 0;
	bool bHidCursorBefore = false;
	bool bIgnoredInputBefore = false;

	FTSTicker::FDelegateHandle Ticker;
	FDelegateHandle KeyHandle;
};
