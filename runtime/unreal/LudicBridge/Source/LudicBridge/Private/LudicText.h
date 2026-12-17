#pragma once

#include "CoreMinimal.h"

/** Writing JSON. */
namespace LudicText
{
	inline FString Quote(const FString& Text)
	{
		FString Out = TEXT("\"");
		for (const TCHAR C : Text)
		{
			if (C == '"' || C == '\\') { Out += '\\'; Out += C; }
			else if (C < ' ') { Out += FString::Printf(TEXT("\\u%04x"), static_cast<int32>(C)); }
			else { Out += C; }
		}
		return Out + TEXT("\"");
	}

	/**
	 * Numbers stay numbers, because Ludic adds them up. They are written again, because "+5" and "05" are not numbers in JSON.
	 * A row of digits too long for a number becomes infinite, which JSON cannot hold, so it stays text.
	 */
	inline FString ToJson(const FString& Value)
	{
		bool bHasDigit = false;
		for (const TCHAR C : Value) { bHasDigit |= FChar::IsDigit(C); }
		const double Number = bHasDigit && Value.IsNumeric() ? FCString::Atod(*Value) : NAN;
		return FMath::IsFinite(Number) ? FString::Printf(TEXT("%.15g"), Number) : Quote(Value);
	}

	/** Two decimals are enough for a place in centimetres, and adding 0 turns -0 into 0. */
	inline FString Rounded(double Value, double Steps = 100) { return FString::Printf(TEXT("%.15g"), FMath::RoundToDouble(Value * Steps) / Steps + 0.0); }

	/** "==" ignores capitals. */
	inline bool IsSame(const FString& A, const FString& B) { return A.Equals(B, ESearchCase::CaseSensitive); }
}
