#include "LudicTesterPrompt.h"

#include "Framework/Application/SlateApplication.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Text/STextBlock.h"

namespace
{
	FSlateFontInfo Font() { return FCoreStyle::GetDefaultFontStyle("Regular", 14); }
}

void SLudicTesterPrompt::Construct(const FArguments& InArgs)
{
	Known = InArgs._Known;
	OnAnswer = InArgs._OnAnswer;
	const FSlateBrush* Plain = FCoreStyle::Get().GetBrush("WhiteBrush");

	// The border fills the screen, so no click reaches the game behind it.
	ChildSlot
	[
		SNew(SBorder)
		.BorderImage(Plain)
		.BorderBackgroundColor(FLinearColor(0, 0, 0, 0.5f))
		.HAlign(HAlign_Center)
		.VAlign(VAlign_Center)
		.Cursor(EMouseCursor::Default)
		[
			SNew(SBorder)
			.BorderImage(Plain)
			.BorderBackgroundColor(FLinearColor(0.02f, 0.02f, 0.03f, 1))
			.Padding(20)
			[
				SNew(SBox).WidthOverride(480)
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 10)
					[
						SNew(STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Bold", 16)).ColorAndOpacity(FLinearColor::White)
						.Text(NSLOCTEXT("Ludic", "WhoIsPlaying", "Who is playing?"))
					]
					+ SVerticalBox::Slot().AutoHeight()
					[
						SAssignNew(Content, SBox)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0, 12, 0, 0)
					[
						// Whether play data reaches Ludic Studio.
						SNew(STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Regular", 11)).AutoWrapText(true).ColorAndOpacity(FLinearColor(0.6f, 0.65f, 0.72f, 1))
						.Text(InArgs._Status)
					]
				]
			]
		]
	];
	if (Known.Code.IsEmpty()) { AskNew(); }
	else { AskKnown(); }
	bFocusPage = false; // The bridge gives the question the keyboard together with the input mode.
}

void SLudicTesterPrompt::Tick(const FGeometry& AllottedGeometry, const double InCurrentTime, const float InDeltaTime)
{
	SCompoundWidget::Tick(AllottedGeometry, InCurrentTime, InDeltaTime);
	// A new page of the question takes the keyboard back from the answer that opened it.
	if (bFocusPage)
	{
		bFocusPage = false;
		FSlateApplication::Get().SetAllUserFocus(AsShared(), EFocusCause::SetDirectly);
	}
}

/** Only moving between the answers goes on. Space, Enter and a gamepad's accept button do nothing here, and nothing reaches the game. */
FReply SLudicTesterPrompt::OnKeyDown(const FGeometry&, const FKeyEvent& InKeyEvent)
{
	return FSlateApplication::Get().GetNavigationDirectionFromKey(InKeyEvent) != EUINavigation::Invalid ? FReply::Unhandled() : FReply::Handled();
}

FReply SLudicTesterPrompt::OnKeyUp(const FGeometry&, const FKeyEvent& InKeyEvent)
{
	return FSlateApplication::Get().GetNavigationDirectionFromKey(InKeyEvent) != EUINavigation::Invalid ? FReply::Unhandled() : FReply::Handled();
}

/** A new code is made before the note is shown, because the note names it. */
void SLudicTesterPrompt::AskNew()
{
	const FString Code = LudicPlayer::NewCode();
	Show({ FText::FromString(LudicPlayer::ConsentNote(Code)) }, {
		{ NSLOCTEXT("Ludic", "IAmAPerson", "I am a person, and that is fine"), [this, Code] { Answer(Code, FString()); } },
		{ NSLOCTEXT("Ludic", "DoNotRecord", "Do not record my play"), [this] { Answer(FString(), FString()); } },
	});
}

void SLudicTesterPrompt::AskKnown()
{
	Show({ FText::FromString(LudicPlayer::ConsentNote(Known.Code)), FText::FromString(FString::Printf(TEXT("This game was played here before, by %s."), *Known.Code)) }, {
		{ NSLOCTEXT("Ludic", "ThatWasMe", "That was me"), [this] { if (Known.HasPlayedToday()) { Answer(Known.Code, FString()); } else { AskWhyAgain(); } } },
		{ NSLOCTEXT("Ludic", "SomeoneElse", "I am someone else"), [this] { AskNew(); } },
		{ NSLOCTEXT("Ludic", "DoNotRecord", "Do not record my play"), [this] { Answer(FString(), FString()); } },
	});
}

void SLudicTesterPrompt::AskWhyAgain()
{
	Show({ NSLOCTEXT("Ludic", "WhyAgain", "Why did you play again today?") }, {
		{ NSLOCTEXT("Ludic", "IWantedTo", "I wanted to"), [this] { Answer(Known.Code, TEXT("own")); } },
		{ NSLOCTEXT("Ludic", "Reminded", "Somebody asked or reminded me"), [this] { Answer(Known.Code, TEXT("reminded")); } },
		{ NSLOCTEXT("Ludic", "NoAnswer", "No answer"), [this] { Answer(Known.Code, FString()); } },
	});
}

void SLudicTesterPrompt::Show(const TArray<FText>& Lines, const TArray<FChoice>& Answers)
{
	TSharedRef<SVerticalBox> Page = SNew(SVerticalBox);
	for (const FText& Line : Lines)
	{
		Page->AddSlot().AutoHeight().Padding(0, 0, 0, 8)
		[
			SNew(STextBlock).Font(Font()).AutoWrapText(true).ColorAndOpacity(FLinearColor::White).Text(Line)
		];
	}
	TSharedRef<SHorizontalBox> Row = SNew(SHorizontalBox);
	for (const FChoice& Choice : Answers)
	{
		const TFunction<void()> Do = Choice.Do;
		TSharedRef<SButton> Button = SNew(SButton).HAlign(HAlign_Center).VAlign(VAlign_Center).ContentPadding(8)
			.OnClicked_Lambda([Do] { Do(); return FReply::Handled(); })
			[ SNew(STextBlock).Font(Font()).AutoWrapText(true).Text(Choice.Text) ];
		Row->AddSlot().FillWidth(1).Padding(0, 0, 8, 0)[ Button ];
	}
	Page->AddSlot().AutoHeight().Padding(0, 6, 0, 0)[ Row ];
	Content->SetContent(Page);
	bFocusPage = true;
}

void SLudicTesterPrompt::Answer(const FString& Code, const FString& Prompted) { OnAnswer.ExecuteIfBound(Code, Prompted); }
