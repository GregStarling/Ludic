#pragma once

#include "CoreMinimal.h"
#include "Dom/JsonValue.h"

/** What the game says about itself, in order. The values are JSON already. */
using FLudicState = TArray<TPair<FString, FString>>;

/** One step of a drive file. The handbook describes the format in LUDIC-M08. */
struct FLudicPlanStep
{
	enum class ETest : uint8 { None, Equals, AtLeast, AtMost };

	int32 Frames = 0;
	int32 MaxFrames = 0;
	/** The game's own name of the event, or "end" for whichever of attempt_win and attempt_fail comes first. */
	FString Event;
	FString StateName;
	ETest Test = ETest::None;
	TSharedPtr<FJsonValue> Wanted;
	TMap<FString, float> Inputs;

	bool IsMet(const FLudicState& State) const;
	bool EndsAt(const FString& Type) const;
};

/** Walks through the steps of a drive file. */
struct FLudicRun
{
	enum class EPhase : uint8 { Loading, Settling, Playing };

	TArray<FLudicPlanStep> Steps;
	TOptional<int32> Seed;
	TFunction<void(const FLudicRun&)> Finished;
	bool bAtNormalSpeed = false;

	EPhase Phase = EPhase::Playing;
	int32 SettleTicks = 0;
	TArray<FString> Done;
	FString LastState = TEXT("null");
	bool bFailed = false;

	bool IsOver() const { return bFailed || Done.Num() == Steps.Num(); }
	bool IsComplete() const { return !bFailed && Done.Num() == Steps.Num(); }
	const FLudicPlanStep* Now() const { return IsOver() ? nullptr : &Steps[Done.Num()]; }
	int32 StepNumber() const { return FMath::Min(Done.Num() + 1, Steps.Num()); }

	/** Call when the level is ready, and after that for each 1/60 s of the game. */
	void Begin(const FLudicState& State);
	void Stepped(const FLudicState& State);
	/** The state at the event itself counts, before the game starts the next round. */
	void NoteEvent(const FString& Event, const FLudicState& State);
	/** The game logged an error during the step that plays now. That step ends with it, and so does the run. */
	void FailStep(const FString& ErrorJson, const FLudicState& State);

	/** Returns false and says why when the text is not a usable drive file. */
	static bool Parse(const FString& Text, FLudicRun& Out, FString& OutError);
	static FString EventName(const FString& Name) { return Name == TEXT("win") ? TEXT("attempt_win") : Name == TEXT("fail") ? TEXT("attempt_fail") : Name; }
	/** What ended_by says: "win" and "fail" for the two ends of an attempt, otherwise the event's own name. */
	static FString EndName(const FString& Type) { return Type == TEXT("attempt_win") ? TEXT("win") : Type == TEXT("attempt_fail") ? TEXT("fail") : Type; }
	static FString ToJson(const FLudicState& State);

private:
	void Finish(const TCHAR* EndedBy, TOptional<bool> Reached, const FString& StateJson, const FLudicState& State, const FString& ErrorJson = FString());

	int32 FramesInStep = 0;
	FString AtEvent;
	FString AtEventName;
};
