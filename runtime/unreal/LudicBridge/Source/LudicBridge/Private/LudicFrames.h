#pragma once

#include "CoreMinimal.h"
#include "LudicText.h"

/** Times in milliseconds, summed up the same way in all engines. */
namespace LudicFrames
{
	/** Upper limits of the histogram in every frame_report. One more count holds everything above. */
	inline const float Limits[] = { 4, 6, 8, 9, 10, 12, 14, 16, 17, 18, 20, 22, 25, 28, 30, 33, 34, 36, 40, 45, 50, 60, 75, 100, 150, 200, 300, 500, 1000 };

	inline FString Histogram(const TArray<float>& Times)
	{
		constexpr int32 Num = UE_ARRAY_COUNT(Limits);
		int32 Counts[Num + 1] = {};
		for (const float Time : Times)
		{
			int32 At = 0;
			while (At < Num && Time > Limits[At]) { At++; }
			Counts[At]++;
		}
		return TEXT("[") + FString::JoinBy(Counts, TEXT(","), [](int32 N) { return FString::FromInt(N); }) + TEXT("]");
	}

	/** The value that this share of the times stays within. */
	inline FString Percentile(const TArray<float>& Times, double Share, double Steps = 10)
	{
		if (Times.IsEmpty()) { return TEXT("null"); }
		TArray<float> Sorted = Times;
		Sorted.Sort();
		return LudicText::Rounded(Sorted[FMath::Max(0, FMath::CeilToInt32(Sorted.Num() * Share) - 1)], Steps);
	}

	inline double Sum(const TArray<float>& Times)
	{
		double All = 0;
		for (const float Time : Times) { All += Time; }
		return All;
	}
}
