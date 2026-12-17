#pragma once

#include "CoreMinimal.h"
#include "LudicPlayer.h"
#include "Widgets/SCompoundWidget.h"

class SBox;
class SButton;

/** The player's code, or nothing for "Do not record my play", and why they came back: "own", "reminded", or nothing. */
DECLARE_DELEGATE_TwoParams(FLudicTesterAnswer, const FString& /*Code*/, const FString& /*Prompted*/);

/**
 * Covers the game with one question: who is playing? It says what is recorded and under which code. It never asks for a name.
 * The answers are those of the web bridge's prompt.
 */
class SLudicTesterPrompt : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SLudicTesterPrompt) {}
		SLATE_ARGUMENT(LudicPlayer::FKnown, Known)
		SLATE_ATTRIBUTE(FText, Status)
		SLATE_EVENT(FLudicTesterAnswer, OnAnswer)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs);
	virtual void Tick(const FGeometry& AllottedGeometry, const double InCurrentTime, const float InDeltaTime) override;

	/**
	 * The question itself has the keyboard first, not an answer, so the jump key agrees to nothing that nobody read.
	 * Tab and the arrow keys or a gamepad's directions reach the answers from there.
	 */
	virtual bool SupportsKeyboardFocus() const override { return true; }
	virtual FReply OnKeyDown(const FGeometry& MyGeometry, const FKeyEvent& InKeyEvent) override;
	virtual FReply OnKeyUp(const FGeometry& MyGeometry, const FKeyEvent& InKeyEvent) override;

private:
	void AskNew();
	void AskKnown();
	void AskWhyAgain();
	struct FChoice
	{
		FText Text;
		TFunction<void()> Do;
	};
	void Show(const TArray<FText>& Lines, const TArray<FChoice>& Answers);
	void Answer(const FString& Code, const FString& Prompted);

	LudicPlayer::FKnown Known;
	FLudicTesterAnswer OnAnswer;
	TSharedPtr<SBox> Content;
	bool bFocusPage = false;
};
