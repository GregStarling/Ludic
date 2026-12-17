#pragma once

#include "CoreMinimal.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "LudicText.h"
#include "Misc/FileHelper.h"
#include "Misc/Guid.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

/** The player's made-up code and the days on which they played this game. Kept on their own computer only, in the game's Saved folder. */
namespace LudicPlayer
{
	/** Shown before anything is saved under a player's code. The same words in every engine. */
	inline FString ConsentNote(const FString& Code)
	{
		return FString::Printf(TEXT("This test version records how you play: when you start, act, fail and win, where you pause, what you answer, how smoothly the game runs, and pictures of the game at some of those moments. It does not ask for your name. You are known by a code, %s, which stays on this device. The people who asked you to test get this data, to improve the game. To have it deleted, give them your code. You can stop at any time by closing the game."), *Code);
	}

	inline bool IsCode(const FString& Code)
	{
		if (Code.Len() != 8 || !Code.StartsWith(TEXT("P-"), ESearchCase::CaseSensitive)) { return false; }
		for (const TCHAR C : Code.Mid(2)) { if (!FChar::IsDigit(C) && !(C >= 'A' && C <= 'Z')) { return false; } }
		return true;
	}

	/** Made from the operating system's random numbers, never from the game's seed, which a program that plays the game sets. */
	inline FString NewCode()
	{
		const TCHAR* Letters = TEXT("23456789ABCDEFGHJKLMNPQRSTUVWXYZ"); // without those that look alike, as in the web bridge
		const FGuid Guid = FGuid::NewGuid();
		const uint64 Bits = (static_cast<uint64>(Guid.A) << 32) | Guid.B;
		FString Code = TEXT("P-");
		for (int32 i = 0; i < 6; i++) { Code += Letters[(Bits >> (5 * i)) & 31]; }
		return Code;
	}

	/** "2026-12-17" as a date, or false. */
	inline bool ReadDay(const FString& Day, FDateTime& Out)
	{
		if (Day.Len() != 10 || Day[4] != '-' || Day[7] != '-') { return false; }
		const int32 Year = FCString::Atoi(*Day.Mid(0, 4)), Month = FCString::Atoi(*Day.Mid(5, 2)), Date = FCString::Atoi(*Day.Mid(8, 2));
		if (!FDateTime::Validate(Year, Month, Date, 0, 0, 0, 0)) { return false; }
		Out = FDateTime(Year, Month, Date);
		return true;
	}

	/** The day on this computer's clock, as the player sees it. */
	inline FString Today() { return FDateTime::Now().ToString(TEXT("%Y-%m-%d")); }

	struct FKnown
	{
		FString Code;
		TArray<FString> Days; // sorted

		bool HasPlayedToday() const { return Days.Contains(Today()); }

		/** The player from an earlier visit, or nobody when there is no usable file. */
		static FKnown Read(const FString& File)
		{
			FKnown Out;
			FString Raw, Code;
			TSharedPtr<FJsonObject> Saved;
			const TArray<TSharedPtr<FJsonValue>>* List = nullptr;
			if (!FFileHelper::LoadFileToString(Raw, *File, FFileHelper::EHashOptions::None, FILEREAD_Silent) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Raw), Saved) ||
				!Saved.IsValid() || !Saved->TryGetStringField(TEXT("id"), Code) || !IsCode(Code) || !Saved->TryGetArrayField(TEXT("days"), List))
			{
				return Out;
			}
			Out.Code = Code;
			for (const TSharedPtr<FJsonValue>& Value : *List)
			{
				FString Day;
				FDateTime Date;
				if (Value.IsValid() && Value->TryGetString(Day) && ReadDay(Day, Date)) { Out.Days.AddUnique(Day); }
			}
			Out.Days.Sort();
			return Out;
		}

		bool Write(const FString& File) const
		{
			using namespace LudicText;
			const FString Json = TEXT("{\"id\":") + Quote(Code) + TEXT(",\"days\":[") + FString::JoinBy(Days, TEXT(","), [](const FString& Day) { return Quote(Day); }) + TEXT("]}\n");
			return FFileHelper::SaveStringToFile(Json, *File, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM);
		}
	};
}
