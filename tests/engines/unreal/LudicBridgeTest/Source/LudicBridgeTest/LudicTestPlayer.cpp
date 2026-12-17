#include "LudicTestPlayer.h"

#include "LudicBridgeSubsystem.h"

#include "Camera/CameraComponent.h"
#include "Components/BoxComponent.h"
#include "Components/CapsuleComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameInstance.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpectatorPawn.h"
#include "GameFramework/SpringArmComponent.h"
#include "GameFramework/WorldSettings.h"
#include "HAL/FileManager.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Misc/Parse.h"
#include "Modules/ModuleManager.h"
#include "UnrealClient.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/SWindow.h"
#include "Widgets/Text/STextBlock.h"

IMPLEMENT_MODULE(FDefaultModuleImpl, LudicBridgeTest)

namespace
{
	/** Far above any level, so the level cannot get in the way. */
	constexpr double FloorZ = 50000;

	void Press(const FKey& Key, uint32 Code = 0)
	{
		FSlateApplication& Slate = FSlateApplication::Get();
		const FKeyEvent Event(Key, FModifierKeysState(), 0, false, Code, Code);
		Slate.ProcessKeyDownEvent(Event);
		if (Code) { Slate.ProcessKeyCharEvent(FCharacterEvent(static_cast<TCHAR>(Code), FModifierKeysState(), 0, false)); }
		Slate.ProcessKeyUpEvent(Event);
	}

	void Walk(const TSharedRef<SWidget>& Widget, const TFunctionRef<void(const TSharedRef<SWidget>&)> Visit)
	{
		Visit(Widget);
		FChildren* Children = Widget->GetChildren();
		for (int32 i = 0; Children && i < Children->Num(); i++) { Walk(Children->GetChildAt(i), Visit); }
	}

	FString TextOf(const TSharedRef<SWidget>& Widget)
	{
		return Widget->GetType() == FName(TEXT("STextBlock")) ? StaticCastSharedRef<STextBlock>(Widget)->GetText().ToString() : FString();
	}

	FString Json(const FString& Text) { return TEXT("\"") + Text.ReplaceCharWithEscapedChar() + TEXT("\""); }
}

bool ULudicTestPlayer::ShouldCreateSubsystem(UObject*) const { return FString(FCommandLine::Get()).Contains(TEXT("LudicTest=")); }

void ULudicTestPlayer::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	Bridge = Collection.InitializeDependency<ULudicBridgeSubsystem>();
	FParse::Value(FCommandLine::Get(), TEXT("LudicTest="), Mode);
	if (Mode == TEXT("attempts")) { PlanAttempts(); }
	if (Mode == TEXT("studio")) { PlanStudio(); }
	if (Mode == TEXT("values")) { PlanValues(); }
	if (Mode == TEXT("menu")) { PlanMenu(); }
	if (Mode == TEXT("returning")) { PlanReturning(); }
	if (Mode == TEXT("drive")) { PlanDrive(); }
	if (Mode == TEXT("refuse")) { PlanRefuse(); }
	if (Mode == TEXT("held")) { PlanHeld(); }
	if (Mode == TEXT("burst")) { PlanBurst(); }
	if (Mode == TEXT("alone"))
	{
		Tasks.Add({ 1, [this]
		{
			Report(TEXT("alone"), FString::Printf(TEXT("{\"save_at_end\":%d}"), Bridge->bSavePlaytestAtEnd ? 1 : 0));
			Bridge->TrackEvent(TEXT("alone"), {});
		} });
		Tasks.Add({ 1, [] {} });
	}
	// A player from an earlier run of this test would get other questions.
	if (Mode == TEXT("prompt") || Mode == TEXT("menu") || Mode == TEXT("refuse")) { IFileManager::Get().Delete(*(FPaths::ProjectSavedDir() / TEXT("Ludic") / TEXT("player.json")), false, false, true); }
	Ticker = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateUObject(this, &ULudicTestPlayer::Tick));
}

void ULudicTestPlayer::Deinitialize()
{
	FTSTicker::GetCoreTicker().RemoveTicker(Ticker);
	Super::Deinitialize();
}

void ULudicTestPlayer::Report(const TCHAR* Name, const FString& Json) const { UE_LOG(LogLudic, Display, TEXT("LUDIC_TEST %s %s"), Name, *Json); }

double ULudicTestPlayer::StepTime() const { return GetGameInstance()->GetWorld()->GetTimeSeconds() - StepFrom; }

void ULudicTestPlayer::Go(EStep Next)
{
	Step = Next;
	StepFrom = GetGameInstance()->GetWorld()->GetTimeSeconds();
	RealStepFrom = FPlatformTime::Seconds();
}

bool ULudicTestPlayer::Tick(float)
{
	const UWorld* World = GetGameInstance()->GetWorld();
	if (!World || !World->HasBegunPlay() || !GetGameInstance()->GetFirstLocalPlayerController()) { return true; }
	if (Tasks.IsValidIndex(Stage))
	{
		if (RealStepFrom == 0) { RealStepFrom = FPlatformTime::Seconds(); }
		if (FPlatformTime::Seconds() - RealStepFrom < Tasks[Stage].After) { return true; }
		RealStepFrom = FPlatformTime::Seconds();
		Tasks[Stage++].Do();
	}
	else if (!Tasks.IsEmpty()) { FPlatformMisc::RequestExit(false); }
	else if (Mode == TEXT("prompt")) { Answer(); }
	else { Play(); }
	return true;
}

void ULudicTestPlayer::StartRound(const TCHAR* Name)
{
	Round = Name;
	Apex = 0;
	ACharacter* C = Character.Get();
	C->GetCharacterMovement()->StopMovementImmediately();
	C->SetActorLocation(FVector(-15000, 0, FloorZ + C->GetCapsuleComponent()->GetScaledCapsuleHalfHeight() + 100), false, nullptr, ETeleportType::TeleportPhysics);
	Go(EStep::Land);
}

void ULudicTestPlayer::Play()
{
	ACharacter* C = Character.Get();
	APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	switch (Step)
	{
	case EStep::Begin:
	{
		C = Cast<ACharacter>(PC->GetPawn());
		if (!C || C->GetWorld()->GetTimeSeconds() < 1) { break; }
		Character = C;
		AActor* Floor = C->GetWorld()->SpawnActor<AActor>();
		UBoxComponent* Box = NewObject<UBoxComponent>(Floor);
		Floor->SetRootComponent(Box);
		Box->InitBoxExtent(FVector(20000, 20000, 50));
		Box->SetCollisionProfileName(TEXT("BlockAll"));
		Box->SetWorldLocation(FVector(0, 0, FloorZ - 50));
		Box->RegisterComponent();
		StartRound(TEXT("first"));
		break;
	}
	case EStep::Land:
		if (StepTime() >= 1) { Go(EStep::Walk); }
		break;

	case EStep::Walk:
		C->AddMovementInput(FVector::ForwardVector, 1);
		if (StepTime() < 2) { MarkX = C->GetActorLocation().X; MarkTime = StepTime(); break; }
		if (StepTime() < 3) { break; }
		Speed = (C->GetActorLocation().X - MarkX) / (StepTime() - MarkTime);
		Go(EStep::Stop);
		break;

	case EStep::Stop:
		if (StepTime() < 1.5) { break; }
		JumpFromZ = C->GetActorLocation().Z;
		C->Jump();
		Go(EStep::Jump);
		break;

	case EStep::Jump:
		Apex = FMath::Max(Apex, C->GetActorLocation().Z - JumpFromZ);
		if (StepTime() > 0.2) { C->StopJumping(); }
		if (StepTime() > 0.3 && C->GetCharacterMovement()->IsMovingOnGround()) { Go(EStep::Measured); }
		break;

	case EStep::Measured:
	{
		// Epic's templates send all looking through one function that Blueprints can call.
		float Look = -1, LookUp = -1;
		UFunction* Turn = C->FindFunction(TEXT("DoLook"));
		if (!Turn) { Turn = C->FindFunction(TEXT("DoAim")); }
		if (Turn)
		{
			struct { float Yaw = 10; float Pitch = 10; } Args;
			const FRotator Before = PC->RotationInput;
			C->ProcessEvent(Turn, &Args);
			PRAGMA_DISABLE_DEPRECATION_WARNINGS
			const APlayerController* Own = GetDefault<APlayerController>(PC->GetClass());
			Look = (PC->RotationInput.Yaw - Before.Yaw) / 10 / Own->GetDeprecatedInputYawScale();
			LookUp = (PC->RotationInput.Pitch - Before.Pitch) / 10 / Own->GetDeprecatedInputPitchScale();
			PRAGMA_ENABLE_DEPRECATION_WARNINGS
		}
		const USpringArmComponent* Arm = C->FindComponentByClass<USpringArmComponent>();
		const UCameraComponent* Camera = C->FindComponentByClass<UCameraComponent>();
		const UCharacterMovementComponent* Move = C->GetCharacterMovement();
		Report(TEXT("round"), FString::Printf(
			TEXT("{\"name\":\"%s\",\"variant\":\"%s\",\"moveSpeed\":%.3f,\"jumpHeight\":%.3f,\"acceleration\":%g,\"deceleration\":%g,\"airControl\":%g,\"cameraArmLength\":%g,\"cameraLagSpeed\":%g,\"fieldOfView\":%g,\"lookSensitivity\":%g,\"lookUp\":%g}"),
			*Round, *Bridge->GetActiveVariant(), Speed, Apex, Move->MaxAcceleration, Move->BrakingDecelerationWalking, Move->AirControl,
			Arm ? Arm->TargetArmLength : -1.f, Arm ? (Arm->bEnableCameraLag ? Arm->CameraLagSpeed : 0.f) : -1.f, Camera ? Camera->FieldOfView : -1.f, Look, LookUp));
		if (Round == TEXT("first"))
		{
			SpeedBeforeEdit = Bridge->GetParam(TEXT("moveSpeed"));
			Report(TEXT("edit"), TEXT("{}"));
			Go(EStep::WaitForEdit);
		}
		else if (Round == TEXT("edited"))
		{
			const bool bNoSuch = Bridge->ApplyVariant(TEXT("NoSuchVariant"));
			const bool bC = Bridge->ApplyVariant(TEXT("C"));
			Report(TEXT("variants"), FString::Printf(TEXT("{\"missing\":%d,\"C\":%d}"), bNoSuch, bC));
			// The game's own step puts the values on the character before the next round measures them.
			StartRound(TEXT("variant"));
		}
		else
		{
			C->SetActorLocation(FVector(0, 0, C->GetWorld()->GetWorldSettings()->KillZ - 1000), false, nullptr, ETeleportType::TeleportPhysics);
			Go(EStep::Fall);
		}
		break;
	}
	case EStep::WaitForEdit:
		if (Bridge->GetParam(TEXT("moveSpeed")) != SpeedBeforeEdit) { StartRound(TEXT("edited")); }
		break;

	case EStep::Fall:
		if ((C || !PC->GetPawn()) && FPlatformTime::Seconds() - RealStepFrom < 10) { break; }
		Report(TEXT("after_fall"), FString::Printf(TEXT("{\"has_new_character\":%d}"), !C && PC->GetPawn()));
		Bridge->TrackEvent(TEXT("attempt_win"), { { TEXT("score"), TEXT("+5.0") }, { TEXT("note"), TEXT("said \"wow\"\n") }, { TEXT("type"), TEXT("ignored") } });
		Go(EStep::Leave);
		FPlatformMisc::RequestExit(false); // At once, because the last events must reach Studio anyway.
		break;

	case EStep::Leave: break;
	}
}

void ULudicTestPlayer::PlanAttempts()
{
	const auto World = [this] { return GetGameInstance()->GetWorld(); };
	const auto PC = [this] { return GetGameInstance()->GetFirstLocalPlayerController(); };
	const auto Add = [this](double After, const TCHAR* Name, TFunction<void()> Do)
	{
		Tasks.Add({ After, [this, Name, Do]
		{
			Bridge->TrackEvent(TEXT("test"), { { TEXT("step"), Name } });
			Bridge->MarkInputActivity();
			Do();
		} });
	};
	const auto Spawn = [=]
	{
		FActorSpawnParameters How;
		How.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		return World()->SpawnActor<APawn>(PC()->GetPawn()->GetClass(), PC()->GetPawn()->GetActorLocation() + FVector(150, 0, 0), FRotator::ZeroRotator, How);
	};
	const auto NewCharacter = [=] { World()->GetAuthGameMode()->RestartPlayer(PC()); };
	const auto Level = [=] { return UWorld::RemovePIEPrefix(World()->GetOutermost()->GetName()); };
	const auto NextLevel = [=] { UGameplayStatics::OpenLevel(World(), *Level()); };
	const auto Travel = [=]
	{
		World()->GetAuthGameMode()->bUseSeamlessTravel = true;
		World()->ServerTravel(Level());
	};
	const auto Leave = [=, this] { Body = PC()->GetPawn(); PC()->UnPossess(); };

	Add(4, TEXT("key"), [] {});
	Add(0.5, TEXT("removed"), [=] { PC()->GetPawn()->Destroy(); });
	Add(2, TEXT("car_appears"), [=, this] { Other = Spawn(); });
	Add(0.5, TEXT("leaves_body"), Leave);
	Add(0.5, TEXT("takes_car"), [=, this] { PC()->Possess(Other.Get()); });
	Add(0.5, TEXT("returns"), [=, this] { PC()->Possess(Body.Get()); });
	Add(0.5, TEXT("dies"), Leave);
	Add(1.2, TEXT("new_one"), NewCharacter);
	Add(0.5, TEXT("body_goes"), [this] { Body->Destroy(); });
	Add(0.5, TEXT("transforms"), [=] { PC()->Possess(Spawn()); });
	Add(0.5, TEXT("watches"), [=] { PC()->Possess(World()->SpawnActor<ASpectatorPawn>()); });
	Add(1.2, TEXT("plays_again"), [=, this] { Bridge->NotePlayerRestart(); PC()->UnPossess(); NewCharacter(); });
	Add(0.5, TEXT("level"), NextLevel);
	Add(2, TEXT("seamless_level"), Travel);
	Add(2, TEXT("leaves_body"), Leave);
	Add(0.5, TEXT("level"), NextLevel);
	Add(2, TEXT("wins"), [this] { Bridge->TrackEvent(TEXT("attempt_win"), {}); });
	Add(0.5, TEXT("level"), NextLevel);
	Add(2, TEXT("spikes"), [this] { Bridge->TrackEvent(TEXT("attempt_fail"), { { TEXT("cause"), TEXT("spikes") } }); });
	Add(0.3, TEXT("leaves_body"), Leave);
	Add(0.5, TEXT("new_one"), NewCharacter);
	Add(0.5, TEXT("spikes"), [this] { Bridge->TrackEvent(TEXT("attempt_fail"), { { TEXT("cause"), TEXT("spikes") } }); });
	Add(0.2, TEXT("leaves_body"), Leave);
	Add(0.2, TEXT("returns"), [=, this] { PC()->Possess(Body.Get()); });
	Add(0.1, TEXT("same_one"), [this] { Bridge->TrackEvent(TEXT("attempt_start"), {}); });
	Add(0.5, TEXT("starts_over"), [this] { Bridge->TrackEvent(TEXT("attempt_start"), { { TEXT("reason"), TEXT("player") } }); });
	Add(0.5, TEXT("cutscene"), Leave);
	Add(3.4, TEXT("returns"), [=, this] { PC()->Possess(Body.Get()); });
	Add(0.5, TEXT("wins"), [this]
	{
		Bridge->TrackEvent(TEXT("attempt_win"), {});
		for (int32 i = 0; i < 300; i++) { Bridge->TrackEvent(TEXT("burst"), { { TEXT("n"), FString::FromInt(i) } }); }
		FPlatformMisc::RequestExit(false);
	});
}

void ULudicTestPlayer::PlanStudio()
{
	Tasks.Add({ 1, [this] { Bridge->ApplyVariant(TEXT("B")); } });
	Tasks.Add({ 1, [this] { Bridge->ApplyVariant(TEXT("C")); } });
	Tasks.Add({ 2, [this] { Report(TEXT("close_studio"), TEXT("{}")); } });
	// Long enough for the plugin to try in vain several times.
	for (int32 i = 0; i < 17; i++) { Tasks.Add({ 1, [this] { Bridge->TrackEvent(TEXT("alone"), {}); } }); }
	Tasks.Add({ 0, [this] { Report(TEXT("open_studio"), TEXT("{}")); } });
	Tasks.Add({ 6, [this] { Bridge->ApplyVariant(TEXT("A")); } });
	Tasks.Add({ 1, [] {} });
}

void ULudicTestPlayer::PlanValues()
{
	const auto SpeedText = [this] { return FString::Printf(TEXT("\"%g\""), Bridge->GetParam(TEXT("moveSpeed"), -1)); };
	const auto Say = [=, this](const TCHAR* Name) { Report(Name, FString::Printf(TEXT("{\"variant\":\"%s\",\"moveSpeed\":%s}"), *Bridge->GetActiveVariant(), *SpeedText())); };
	Tasks.Add({ 1, [=, this]
	{
		TArray<FString> Seen;
		for (const float Value : { 1e6f, -5.f, NAN, INFINITY, 777.f })
		{
			Bridge->SetParam(TEXT("moveSpeed"), Value);
			Seen.Add(SpeedText());
		}
		Bridge->SetParam(TEXT("MOVESPEED"), 5);
		Bridge->SetParam(TEXT("mine"), NAN);
		Report(TEXT("set"), FString::Printf(TEXT("{\"moveSpeed\":[%s],\"after_other_name\":%s,\"has_mine\":%d}"), *FString::Join(Seen, TEXT(",")), *SpeedText(), Bridge->HasParam(TEXT("mine"))));

		FString Folder;
		TArray<FString> Files;
		FParse::Value(FCommandLine::Get(), TEXT("LudicFiles="), Folder);
		IFileManager::Get().FindFiles(Files, *(Folder / TEXT("*.json")), true, false);
		for (const FString& File : Files)
		{
			FString Text, Error;
			FLudicTuning Read;
			FFileHelper::LoadFileToString(Text, *(Folder / File));
			Report(TEXT("file"), FString::Printf(TEXT("{\"name\":\"%s\",\"accepted\":%d}"), *FPaths::GetBaseFilename(File), FLudicTuning::Parse(Text, Read, Error)));
		}
		Report(TEXT("write_small_letters"), TEXT("{}"));
	} });
	Tasks.Add({ 2, [=, this]
	{
		Say(TEXT("after_small_letters"));
		Bridge->TrackEvent("documented_call"); // As the handbook and DefaultGame.ini show it.
		Bridge->TrackEvent(TEXT("pickup"), { { TEXT("id"), FString::ChrN(400, '9') }, { TEXT("count"), TEXT("3") }, { TEXT("Type"), TEXT("coin") } });

		// What Play In Editor does for two players.
		UGameInstance* Games[2];
		for (UGameInstance*& Game : Games)
		{
			Game = NewObject<UGameInstance>(GEngine);
			Game->AddToRoot();
			Game->InitializeStandalone();
			Game->GetSubsystem<ULudicBridgeSubsystem>()->TrackEvent(TEXT("player"), { { TEXT("who"), &Game == Games ? TEXT("one") : TEXT("two") } });
		}
		for (UGameInstance* Game : Games) { Game->Shutdown(); }

		Bridge->SetParam(TEXT("moveSpeed"), 777);
		Report(TEXT("write_broken"), TEXT("{}"));
	} });
	Tasks.Add({ 2, [=] { Say(TEXT("after_broken")); } });
}

void ULudicTestPlayer::PlanMenu()
{
	const auto Note = [this](const TCHAR* Name)
	{
		UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient();
		Report(Name, FString::Printf(TEXT("{\"asking\":%d,\"source\":\"%s\",\"input_off\":%d,\"capture\":%d,\"menu_has_keys\":%d,\"clicks\":%d}"), Bridge->IsAskingTester(), *Bridge->GetPlaySource(),
			Viewport->IgnoreInput(), static_cast<int32>(Viewport->GetMouseCaptureMode()), Menu && Menu->HasKeyboardFocus(), MenuClicks));
	};
	Tasks.Add({ 4, [this]
	{
		Menu = SNew(SButton).OnClicked_Lambda([this] { MenuClicks++; return FReply::Handled(); });
		GetGameInstance()->GetGameViewportClient()->AddViewportWidgetContent(Menu.ToSharedRef());
		GetGameInstance()->GetFirstLocalPlayerController()->SetInputMode(FInputModeUIOnly().SetWidgetToFocus(Menu));
	} });
	Tasks.Add({ 1, [=, this]
	{
		Note(TEXT("menu_opened"));
		ReportPrompt(TEXT("first_question"));
		if (APawn* Pawn = GetGameInstance()->GetFirstLocalPlayerController()->GetPawn()) { Pawn->Destroy(); } // Nobody is playing, so this is no failure.
	} });
	Tasks.Add({ 2, [=, this] { PressAnswer(TEXT("I am a person, and that is fine")); } });
	Tasks.Add({ 1, [=] { Note(TEXT("menu_back")); Press(EKeys::SpaceBar, ' '); } }); // The menu's own button
	Tasks.Add({ 1, [=, this]
	{
		Note(TEXT("menu_used"));
		Bridge->AskTester(); // Somebody answered already, so nothing opens.
		GetGameInstance()->GetGameViewportClient()->RemoveViewportWidgetContent(Menu.ToSharedRef());
		GetGameInstance()->GetFirstLocalPlayerController()->SetInputMode(FInputModeGameOnly());
	} });
	Tasks.Add({ 0.5, [=, this]
	{
		Note(TEXT("answered"));
		Report(TEXT("tester"), FString::Printf(TEXT("{\"id\":\"%s\"}"), *Bridge->GetTesterId()));
		Press(EKeys::Two, '2');
		Report(TEXT("edit"), TEXT("{}"));
		FSlateApplication::Get().ProcessKeyDownEvent(FKeyEvent(EKeys::W, FModifierKeysState(), 0, false, 'w', 'w'));
	} });
	const auto Say = [this](const TCHAR* Name) { Report(Name, FString::Printf(TEXT("{\"variant\":\"%s\",\"moveSpeed\":%g}"), *Bridge->GetActiveVariant(), Bridge->GetParam(TEXT("moveSpeed"), -1))); };
	Tasks.Add({ 4, [=]
	{
		Say(TEXT("key_two"));
		FSlateApplication::Get().ProcessKeyUpEvent(FKeyEvent(EKeys::W, FModifierKeysState(), 0, false, 'w', 'w'));
		Press(EKeys::One, '1');
		Say(TEXT("key_one"));
	} });
}

void ULudicTestPlayer::Answer()
{
	UGameViewportClient* Viewport = GetGameInstance()->GetGameViewportClient();
	const APlayerController* PC = GetGameInstance()->GetFirstLocalPlayerController();
	if (RealStepFrom == 0) { RealStepFrom = FPlatformTime::Seconds(); }
	if (FPlatformTime::Seconds() - RealStepFrom < (Stage == 0 ? 5 : 1)) { return; }
	RealStepFrom = FPlatformTime::Seconds();

	const auto Note = [&](const TCHAR* Name)
	{
		Report(Name, FString::Printf(TEXT("{\"asking\":%d,\"source\":\"%s\",\"input_off\":%d,\"capture\":%d,\"variant\":\"%s\",\"x\":%.1f,\"y\":%.1f,\"yaw\":%.2f,\"pitch\":%.2f}"),
			Bridge->IsAskingTester(), *Bridge->GetPlaySource(), Viewport->IgnoreInput(), static_cast<int32>(Viewport->GetMouseCaptureMode()), *Bridge->GetActiveVariant(),
			PC->GetPawn() ? PC->GetPawn()->GetActorLocation().X : 0, PC->GetPawn() ? PC->GetPawn()->GetActorLocation().Y : 0,
			PC->GetControlRotation().Yaw, FRotator::NormalizeAxis(PC->GetControlRotation().Pitch)));
	};
	FString Shot;
	FParse::Value(FCommandLine::Get(), TEXT("LudicShot="), Shot);

	switch (Stage++)
	{
	case 0:
		Note(TEXT("open"));
		if (!Shot.IsEmpty()) { FScreenshotRequest::RequestScreenshot(Shot, true, false); }
		break;
	case 1:
		ReportPrompt(TEXT("question"));
		// Keys of the game reach the question, not the game.
		Press(EKeys::W, 'w');
		Press(EKeys::Three, '3');
		break;
	case 2:
		Note(TEXT("typed"));
		// The question has the keys, so these choose nothing. Tab reaches the first answer.
		Press(EKeys::SpaceBar, ' ');
		Press(EKeys::Enter, '\r');
		Note(TEXT("enter_and_space"));
		Press(EKeys::Tab, '\t');
		Press(EKeys::Enter, '\r');
		break;
	case 3:
		Note(TEXT("answered"));
		Press(EKeys::Two, '2');
		FSlateApplication::Get().ProcessKeyDownEvent(FKeyEvent(EKeys::W, FModifierKeysState(), 0, false, 'w', 'w'));
		break;
	case 4:
		Note(TEXT("played"));
		FPlatformMisc::RequestExit(false);
		break;
	default: break;
	}
}

/** Every text on the screen, and how many fields take typing. tests/engines/unreal-game.mjs compares them with the web prompt. */
void ULudicTestPlayer::ReportPrompt(const TCHAR* Name) const
{
	TArray<FString> Texts;
	int32 TextBoxes = 0;
	if (const TSharedPtr<SWindow> Window = GetGameInstance()->GetGameViewportClient()->GetWindow())
	{
		Walk(Window.ToSharedRef(), [&](const TSharedRef<SWidget>& Widget)
		{
			if (Widget->GetType().ToString().Contains(TEXT("EditableText"))) { TextBoxes++; }
			const FString Text = TextOf(Widget);
			if (!Text.IsEmpty()) { Texts.Add(Json(Text)); }
		});
	}
	Report(Name, FString::Printf(TEXT("{\"texts\":[%s],\"text_boxes\":%d}"), *FString::Join(Texts, TEXT(",")), TextBoxes));
}

/** Gives the keyboard to the answer with this text and presses Enter, as a person who tabs to it would. */
bool ULudicTestPlayer::PressAnswer(const FString& Text) const
{
	TSharedPtr<SWidget> Found;
	if (const TSharedPtr<SWindow> Window = GetGameInstance()->GetGameViewportClient()->GetWindow())
	{
		Walk(Window.ToSharedRef(), [&](const TSharedRef<SWidget>& Widget)
		{
			if (Found || Widget->GetType() != FName(TEXT("SButton"))) { return; }
			Walk(Widget, [&](const TSharedRef<SWidget>& Inside) { if (TextOf(Inside) == Text) { Found = Widget; } });
		});
	}
	if (!Found) { return false; }
	FSlateApplication::Get().SetAllUserFocus(Found, EFocusCause::Navigation);
	Press(EKeys::Enter, '\r');
	return true;
}

void ULudicTestPlayer::PlanReturning()
{
	Tasks.Add({ 4, [this] { ReportPrompt(TEXT("known_player")); Press(EKeys::Tab, '\t'); Press(EKeys::Enter, '\r'); } }); // "That was me"
	Tasks.Add({ 1, [this] { ReportPrompt(TEXT("why_again")); Press(EKeys::Tab, '\t'); Press(EKeys::Enter, '\r'); } }); // "I wanted to"
	Tasks.Add({ 1, [this] { Report(TEXT("returned"), FString::Printf(TEXT("{\"tester\":\"%s\",\"source\":\"%s\"}"), *Bridge->GetTesterId(), *Bridge->GetPlaySource())); } });
	Tasks.Add({ 4.5, [this] { Bridge->TrackEvent(TEXT("attempt_win"), {}); } }); // after a hesitation
	Tasks.Add({ 2, [] {} });
}

void ULudicTestPlayer::PlanDrive()
{
	FString File;
	FParse::Value(FCommandLine::Get(), TEXT("LudicTestDrive="), File);
	Bridge->OnDriveInput.AddDynamic(this, &ULudicTestPlayer::OnDriveInput);
	Bridge->OnDriveDone.AddDynamic(this, &ULudicTestPlayer::OnDriveDone);
	Tasks.Add({ 3, [this] { Bridge->TrackEvent(TEXT("attempt_fail"), { { TEXT("cause"), TEXT("setup") } }); } });
	Tasks.Add({ 1, [this, File] { Report(TEXT("drive_started"), FString::Printf(TEXT("{\"ok\":%d}"), Bridge->DriveFile(File, File + TEXT(".result.json")))); } });
	Tasks.Add({ 60, [] {} }); // OnDriveDone ends the game.
}

void ULudicTestPlayer::OnDriveInput(const FString& Action, float Value)
{
	if (Action == TEXT("boom") && Value != 0) { Bridge->TrackEvent(TEXT("attempt_fail"), { { TEXT("cause"), TEXT("drive_end") } }); }
	if (Action == TEXT("oops") && Value != 0) { UE_LOG(LogTemp, Error, TEXT("The test game broke on purpose.")); }
}

void ULudicTestPlayer::OnDriveDone(bool bReached, const FString& StateJson)
{
	Report(TEXT("drive_done"), FString::Printf(TEXT("{\"reached\":%d}"), bReached));
	FPlatformMisc::RequestExit(false);
}

void ULudicTestPlayer::PlanRefuse()
{
	const auto Say = [this](const TCHAR* Name, const FString& File)
	{
		Report(Name, FString::Printf(TEXT("{\"asking\":%d,\"source\":\"%s\",\"file\":%s,\"file_exists\":%d,\"status\":%s,\"input_off\":%d}"), Bridge->IsAskingTester(), *Bridge->GetPlaySource(), *Json(File),
			!File.IsEmpty() && IFileManager::Get().FileExists(*File), *Json(Bridge->GetConnectionText()), GetGameInstance()->GetGameViewportClient()->IgnoreInput()));
	};
	Tasks.Add({ 5, [=, this]
	{
		Bridge->TrackEvent(TEXT("before_answer"), {});
		Saved = Bridge->ExportPlaytestBundle();
		Say(TEXT("saved_before"), Saved);
		ReportPrompt(TEXT("question"));
	} });
	Tasks.Add({ 1, [=, this] { Say(TEXT("typed"), Saved); PressAnswer(TEXT("Do not record my play")); } });
	Tasks.Add({ 1, [=, this]
	{
		Say(TEXT("refused"), Saved);
		Bridge->TrackEvent(TEXT("after_refusal"), {});
		Bridge->AskTester();
	} });
	Tasks.Add({ 1, [=, this] { Say(TEXT("asked_again"), Bridge->ExportPlaytestBundle()); } });
	Tasks.Add({ 3, [] {} });
}

void ULudicTestPlayer::PlanHeld()
{
	const auto Key = [](const FKey& K, uint32 Code, bool bDown, bool bRepeat = false)
	{
		const FKeyEvent Event(K, FModifierKeysState(), 0, bRepeat, Code, Code);
		if (bDown) { FSlateApplication::Get().ProcessKeyDownEvent(Event); }
		else { FSlateApplication::Get().ProcessKeyUpEvent(Event); }
	};
	const auto Say = [this](const TCHAR* Name) { Report(Name, FString::Printf(TEXT("{\"asking\":%d,\"source\":\"%s\"}"), Bridge->IsAskingTester(), *Bridge->GetPlaySource())); };
	// Jumping right away agrees to nothing.
	Tasks.Add({ 4, [=] { Press(EKeys::SpaceBar, ' '); Press(EKeys::Enter, '\r'); } });
	Tasks.Add({ 1, [=] { Say(TEXT("jumped")); Press(EKeys::Tab, '\t'); Press(EKeys::SpaceBar, ' '); } }); // "I am a person, and that is fine"
	Tasks.Add({ 1, [=] { Say(TEXT("tab_space")); Key(EKeys::W, 'w', true); } });
	Tasks.Add({ 1, [=, this]
	{
		Key(EKeys::W, 'w', true, true);
		APawn* Pawn = GetGameInstance()->GetFirstLocalPlayerController()->GetPawn();
		Pawn->SetActorLocation(FVector(0, 0, Pawn->GetWorld()->GetWorldSettings()->KillZ - 1000), false, nullptr, ETeleportType::TeleportPhysics);
		Report(TEXT("falls"), TEXT("{}"));
	} });
	for (int32 i = 0; i < 8; i++) { Tasks.Add({ 0.5, [=] { Key(EKeys::W, 'w', true, true); } }); }
	Tasks.Add({ 0.5, [=, this] { Report(TEXT("back"), FString::Printf(TEXT("{\"has_character\":%d}"), GetGameInstance()->GetFirstLocalPlayerController()->GetPawn() != nullptr)); Press(EKeys::Two, '2'); } });
	Tasks.Add({ 0.5, [=] { Press(EKeys::One, '1'); Key(EKeys::W, 'w', true, true); } });
	Tasks.Add({ 1, [=] { Key(EKeys::W, 'w', false); } });
	Tasks.Add({ 1, [] {} });
}

void ULudicTestPlayer::PlanBurst()
{
	Tasks.Add({ 4, [] { Press(EKeys::Tab, '\t'); Press(EKeys::Enter, '\r'); } }); // "I am a person, and that is fine"
	// Long enough for a hesitation, whose picture Studio refuses once.
	Tasks.Add({ 5, [this]
	{
		for (int32 i = 0; i < 8; i++) { Bridge->TrackEvent(i % 2 ? TEXT("attempt_win") : TEXT("attempt_fail"), { { TEXT("cause"), FString::Printf(TEXT("burst %d"), i) } }); }
		Report(TEXT("burst"), TEXT("{}"));
	} });
	Tasks.Add({ 6, [] {} });
}
