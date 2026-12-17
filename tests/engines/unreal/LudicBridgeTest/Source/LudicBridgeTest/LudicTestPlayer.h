#pragma once

#include "Containers/Ticker.h"
#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "LudicTestPlayer.generated.h"

class ACharacter;
class APawn;
class SWidget;
class ULudicBridgeSubsystem;

/**
 * Plays the game and reports what it measured. tests/engines/unreal-game.mjs decides whether that is right.
 *   -LudicTest=play     walk, jump and look, then again after the tuning file changes and in variant C, then fall out of the level
 *   -LudicTest=prompt   answer the question "Who is playing?" with typed keys, then use the game's own keys
 *   -LudicTest=attempts lose, swap and replace the character, and change levels
 *   -LudicTest=studio   change the variant while Studio closes and opens again
 *   -LudicTest=values   set values, read good and bad tuning files, and run two more games in the same program
 *   -LudicTest=menu     open a menu while the question is on screen, answer "Not now", then ask and answer again
 *   -LudicTest=returning answer as a player who played here on an earlier day, wait, then win, with Studio taking pictures
 *   -LudicTest=drive    end an attempt, then play -LudicTestDrive=<drive file>, whose input "boom" makes the game fail
 *   -LudicTest=alone    report one event and end, for a run in which Studio never answers
 *   -LudicTest=refuse   save a playtest, then answer "Do not record my play", then ask again
 *   -LudicTest=held     hold a direction while the character falls and comes back, with repeats and Ludic's own keys
 *   -LudicTest=burst    end eight attempts in one frame, so more pictures wait than Ludic keeps
 */
UCLASS()
class ULudicTestPlayer : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual bool ShouldCreateSubsystem(UObject* Outer) const override;
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	virtual void Deinitialize() override;

private:
	enum class EStep { Begin, Land, Walk, Stop, Jump, Measured, WaitForEdit, Fall, Leave };

	bool Tick(float);
	void Play();
	void Answer();
	void PlanAttempts();
	void PlanStudio();
	void PlanValues();
	void PlanMenu();
	void PlanReturning();
	void PlanRefuse();
	void PlanHeld();
	void PlanBurst();
	void PlanDrive();
	void ReportPrompt(const TCHAR* Name) const;
	bool PressAnswer(const FString& Text) const;

	UFUNCTION()
	void OnDriveInput(const FString& Action, float Value);
	UFUNCTION()
	void OnDriveDone(bool bReached, const FString& StateJson);
	void Go(EStep Next);
	void StartRound(const TCHAR* Name);
	void Report(const TCHAR* Name, const FString& Json) const;
	double StepTime() const;

	/** For the modes that are a list of things to do, each some real seconds after the one before. */
	struct FTask
	{
		double After;
		TFunction<void()> Do;
	};
	TArray<FTask> Tasks;
	TWeakObjectPtr<APawn> Body, Other;
	TSharedPtr<SWidget> Menu;
	int32 MenuClicks = 0;
	FString Saved;

	ULudicBridgeSubsystem* Bridge = nullptr;
	TWeakObjectPtr<ACharacter> Character;
	FString Mode;
	FString Round;
	EStep Step = EStep::Begin;
	double StepFrom = 0;
	double RealStepFrom = 0;
	double MarkX = 0, MarkTime = 0, JumpFromZ = 0, Apex = 0, Speed = 0;
	float SpeedBeforeEdit = 0;
	int32 Stage = 0;
	FTSTicker::FDelegateHandle Ticker;
};
