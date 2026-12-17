// Pictures and states of wins, failures and hesitations, sent to Studio like the web bridge's snapshots. The handbook describes them in LUDIC-M09.

#include "LudicBridgeSubsystem.h"

#include "Async/Async.h"
#include "Engine/GameInstance.h"
#include "Engine/GameViewportClient.h"
#include "IImageWrapperModule.h"
#include "ImageCore.h"
#include "LudicText.h"
#include "Misc/App.h"
#include "Misc/Base64.h"
#include "Modules/ModuleManager.h"
#include "UnrealClient.h"

using namespace LudicText;

namespace
{
	/** Pictures are made smaller until they fit, in place of losing them. */
	constexpr int32 MaxPictureChars = 900000;
	constexpr int32 MaxPictureWidth = 1280;
	constexpr int32 MaxWaitingPictures = 5;
	constexpr int32 MaxStateChars = 200000;

	void Halve(TArray<FColor>& Pixels, int32& Width, int32& Height)
	{
		const int32 NewWidth = FMath::Max(1, Width / 2), NewHeight = FMath::Max(1, Height / 2);
		TArray<FColor> Smaller;
		Smaller.SetNumUninitialized(NewWidth * NewHeight);
		for (int32 Y = 0; Y < NewHeight; Y++)
		{
			for (int32 X = 0; X < NewWidth; X++)
			{
				uint32 Sum[3] = {};
				for (int32 Part = 0; Part < 4; Part++)
				{
					const FColor& C = Pixels[FMath::Min(Y * 2 + Part / 2, Height - 1) * Width + FMath::Min(X * 2 + Part % 2, Width - 1)];
					Sum[0] += C.R;
					Sum[1] += C.G;
					Sum[2] += C.B;
				}
				Smaller[Y * NewWidth + X] = FColor(static_cast<uint8>(Sum[0] / 4), static_cast<uint8>(Sum[1] / 4), static_cast<uint8>(Sum[2] / 4), 255);
			}
		}
		Pixels = MoveTemp(Smaller);
		Width = NewWidth;
		Height = NewHeight;
	}

	/** Runs away from the game thread, so the game does not wait for it. */
	void Encode(IImageWrapperModule& Images, TArray<FColor> Pixels, int32 Width, int32 Height, FString& OutPicture, FString& OutProblem)
	{
		if (Pixels.Num() != Width * Height || Pixels.IsEmpty())
		{
			OutProblem = TEXT("Unreal gave a picture of the wrong size.");
			return;
		}
		while (Width > MaxPictureWidth) { Halve(Pixels, Width, Height); }
		for (;;)
		{
			TArray64<uint8> Jpeg;
			if (!Images.CompressImage(Jpeg, EImageFormat::JPEG, FImageView(Pixels.GetData(), Width, Height), 85))
			{
				OutProblem = TEXT("Unreal could not turn the picture into a JPEG file.");
				return;
			}
			FString Text = TEXT("data:image/jpeg;base64,") + FBase64::Encode(Jpeg.GetData(), static_cast<uint32>(Jpeg.Num()));
			if (Text.Len() <= MaxPictureChars)
			{
				OutPicture = MoveTemp(Text);
				return;
			}
			if (Width < 64)
			{
				OutProblem = TEXT("The picture stayed too large to send.");
				return;
			}
			Halve(Pixels, Width, Height);
		}
	}
}

/**
 * Keeps the state of this moment and asks Unreal for a picture of the frame that shows it. Returns an ID for KeepMoment and ForgetMoment, or 0.
 * A moment that is not sure yet waits for KeepMoment. Without Studio nothing is kept, so nothing can fail.
 */
int32 ULudicBridgeSubsystem::TakeMoment(const TCHAR* Label, int32 AtMs, bool bIsSure)
{
	if (!IsRecording() || !MayKeep() || IsRelease() || bIsCapture || bClosed || !IsSame(Connection, TEXT("connected"))) { return 0; }
	FString State = GetStateJson();
	if (State.Len() > MaxStateChars) { State = TEXT("{\"too_large\":\"The state is too large to save with a picture.\"}"); }
	const FMoment Moment{ NextMomentId++, FString::Printf(TEXT("{\"t_ms\":%d,\"label\":%s,\"variant\":%s,\"state\":%s"), AtMs, *Quote(Label), *Quote(ActiveVariant), *State) };
	if (bIsSure) { Wanted.Add(Moment.Id); }

	const UGameViewportClient* Window = GetGameInstance()->GetGameViewportClient();
	if (!FApp::CanEverRender()) { FinishMoments({ Moment }, FString(), TEXT("This run has no graphics, such as with -nullrhi, so there is no picture.")); }
	else if (!Window || !Window->Viewport) { FinishMoments({ Moment }, FString(), TEXT("This game has no window, so there is no picture.")); }
	else if (FScreenshotRequest::IsScreenshotRequested() && !bShotRequested) { FinishMoments({ Moment }, FString(), TEXT("The game took a screenshot of its own at this moment.")); }
	else
	{
		WaitingForScreen.Add(Moment);
		if (!bShotRequested)
		{
			// Only while a picture is wanted, because Unreal saves no screenshot file of its own while anything listens.
			ShotHandle = UGameViewportClient::OnScreenshotCaptured().AddUObject(this, &ULudicBridgeSubsystem::OnScreenshot);
			HdrShotHandle = UGameViewportClient::OnHDRScreenshotCaptured().AddUObject(this, &ULudicBridgeSubsystem::OnHdrScreenshot);
			ShotDoneHandle = FScreenshotRequest::OnScreenshotRequestProcessed().AddUObject(this, &ULudicBridgeSubsystem::OnScreenshotDone);
			bShotRequested = true;
			// The frame that this tick draws, with the game's own interface, and without the editor around it.
			FScreenshotRequest::RequestScreenshot(true, true);
		}
	}
	return Moment.Id;
}

void ULudicBridgeSubsystem::KeepMoment(int32 Id)
{
	if (!Id) { return; }
	if (const FDoneMoment* Done = Unsure.Find(Id))
	{
		QueuePicture(*Done);
		Unsure.Remove(Id);
		SendNews();
	}
	else { Wanted.Add(Id); }
}

void ULudicBridgeSubsystem::ForgetMoment(int32 Id)
{
	Unsure.Remove(Id);
	Wanted.Remove(Id);
}

void ULudicBridgeSubsystem::StopWaitingForScreenshot()
{
	UGameViewportClient::OnScreenshotCaptured().Remove(ShotHandle);
	UGameViewportClient::OnHDRScreenshotCaptured().Remove(HdrShotHandle);
	FScreenshotRequest::OnScreenshotRequestProcessed().Remove(ShotDoneHandle);
	ShotHandle.Reset();
	HdrShotHandle.Reset();
	ShotDoneHandle.Reset();
	bShotRequested = false;
}

void ULudicBridgeSubsystem::OnScreenshot(int32 Width, int32 Height, const TArray<FColor>& Colors)
{
	if (!bShotRequested) { return; }
	StopWaitingForScreenshot();
	TArray<FMoment> Done = MoveTemp(WaitingForScreen);
	WaitingForScreen.Reset();
	if (!Images) { Images = &FModuleManager::LoadModuleChecked<IImageWrapperModule>(TEXT("ImageWrapper")); }
	IImageWrapperModule* Module = Images;
	const TWeakObjectPtr<ULudicBridgeSubsystem> Self(this);
	Async(EAsyncExecution::ThreadPool, [Self, Module, Done = MoveTemp(Done), Pixels = Colors, Width, Height]() mutable
	{
		FString Picture, Problem;
		Encode(*Module, MoveTemp(Pixels), Width, Height, Picture, Problem);
		AsyncTask(ENamedThreads::GameThread, [Self, Done = MoveTemp(Done), Picture = MoveTemp(Picture), Problem = MoveTemp(Problem)]()
		{
			if (ULudicBridgeSubsystem* Bridge = Self.Get()) { Bridge->FinishMoments(Done, Picture, Problem); }
		});
	});
}

void ULudicBridgeSubsystem::OnHdrScreenshot(int32 Width, int32 Height, const TArray<FLinearColor>& Colors)
{
	TArray<FColor> Plain;
	Plain.Reserve(Colors.Num());
	for (const FLinearColor& Color : Colors) { Plain.Add(Color.ToFColor(true)); }
	OnScreenshot(Width, Height, Plain);
}

/** Unreal handled the request but could not read the picture. */
void ULudicBridgeSubsystem::OnScreenshotDone()
{
	if (!bShotRequested) { return; }
	StopWaitingForScreenshot();
	const TArray<FMoment> Done = MoveTemp(WaitingForScreen);
	WaitingForScreen.Reset();
	FinishMoments(Done, FString(), TEXT("Unreal could not read the picture of this moment."));
}

FString ULudicBridgeSubsystem::FDoneMoment::ToJson() const
{
	return Picture.IsEmpty()
		? Json + TEXT(",\"screenshot_data_url\":null,\"no_picture\":") + Quote(Problem) + TEXT("}")
		: Json + TEXT(",\"screenshot_data_url\":\"") + Picture + TEXT("\"}"); // Base64 needs no escapes.
}

void ULudicBridgeSubsystem::FinishMoments(const TArray<FMoment>& Done, const FString& Picture, const FString& Problem)
{
	if (bClosed || bRefused) { return; }
	for (const FMoment& Moment : Done)
	{
		const FDoneMoment Finished{ Moment.Json, Picture, Picture.IsEmpty() ? Problem : FString() };
		if (Wanted.Remove(Moment.Id)) { QueuePicture(Finished); }
		else { Unsure.Add(Moment.Id, Finished); }
	}
	SendNews();
}

/** Too many pictures at once would fill the memory, so the oldest waiting one goes. Its moment and state still reach Studio. */
void ULudicBridgeSubsystem::QueuePicture(const FDoneMoment& Moment)
{
	Pictures.Add(Moment);
	TArray<FDoneMoment*> WithPicture;
	for (FDoneMoment& Waiting : Pictures) { if (!Waiting.Picture.IsEmpty()) { WithPicture.Add(&Waiting); } }
	if (WithPicture.Num() > MaxWaitingPictures)
	{
		WithPicture[0]->Picture.Reset();
		WithPicture[0]->Problem = TEXT("Too many moments at once.");
		PicturesLost++;
		UE_LOG(LogLudic, Warning, TEXT("Studio did not take the pictures fast enough, so the oldest waiting one was left out. Its moment is still sent."));
	}
}
