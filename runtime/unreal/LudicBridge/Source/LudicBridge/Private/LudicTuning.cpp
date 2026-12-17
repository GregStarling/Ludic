#include "LudicBridgeSubsystem.h"

#include "Dom/JsonObject.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	bool ReadNumber(const TSharedPtr<FJsonObject>& Object, const FString& Field, const FString& Name, double& Out, FString& Error)
	{
		// TryGetNumberField also turns text such as "5" into a number, so check the type first.
		// It also accepts NaN, and numbers too large for the 32 bits that the game's own values have.
		if (Object->HasTypedField<EJson::Number>(Field) && Object->TryGetNumberField(Field, Out) && FMath::IsFinite(static_cast<float>(Out))) { return true; }
		Error = Name + TEXT(".") + Field + TEXT(" must be a number, and not too large for Unreal.");
		return false;
	}

	bool ReadName(const TSharedPtr<FJsonObject>& Object, const FString& Field, FString& Out)
	{
		return Object->HasTypedField<EJson::String>(Field) && Object->TryGetStringField(Field, Out) && !Out.TrimStartAndEnd().IsEmpty();
	}
}

TLudicNames<double> FLudicTuning::Resolve(const FString& Variant) const
{
	TLudicNames<double> Out;
	for (const TPair<FString, FParam>& P : Params) { Out.Add(P.Key, P.Value.Default); }
	if (const TLudicNames<double>* Changes = Variants.Find(Variant)) { Out.Append(*Changes); }
	return Out;
}

bool FLudicTuning::Parse(const FString& Text, FLudicTuning& Out, FString& OutError)
{
	Out = FLudicTuning();
	TSharedPtr<FJsonObject> Root;
	const TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Text);
	if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid())
	{
		OutError = TEXT("Invalid JSON. ") + Reader->GetErrorMessage();
		return false;
	}

	FString Version;
	const TSharedPtr<FJsonObject>* ParamsObject = nullptr;
	const TSharedPtr<FJsonObject>* VariantsObject = nullptr;
	if (!ReadName(Root, TEXT("schema_version"), Version) || Version != TEXT("1.0.0")) { OutError = TEXT("schema_version must be \"1.0.0\"."); return false; }
	if (!ReadName(Root, TEXT("game"), Out.Game)) { OutError = TEXT("game must be a name."); return false; }
	if (!ReadName(Root, TEXT("active_variant"), Out.ActiveVariant)) { OutError = TEXT("active_variant must be a name."); return false; }
	if (!Root->TryGetObjectField(TEXT("params"), ParamsObject)) { OutError = TEXT("params must be an object."); return false; }
	if (!Root->TryGetObjectField(TEXT("variants"), VariantsObject)) { OutError = TEXT("variants must be an object."); return false; }

	for (const auto& Entry : (*ParamsObject)->Values)
	{
		const FString Key(*Entry.Key); // The key is FString before 5.8 and a shared string from 5.8.
		const TSharedPtr<FJsonObject>* Def = nullptr;
		FParam P;
		double Step = 0;
		FString Name;
		if (!Entry.Value.IsValid() || !Entry.Value->TryGetObject(Def)) { OutError = Key + TEXT(" must be an object."); return false; }
		if (!ReadNumber(*Def, TEXT("min"), Key, P.Min, OutError) || !ReadNumber(*Def, TEXT("max"), Key, P.Max, OutError) ||
			!ReadNumber(*Def, TEXT("default"), Key, P.Default, OutError) || !ReadNumber(*Def, TEXT("step"), Key, Step, OutError)) { return false; }
		if (P.Default < P.Min || P.Default > P.Max) { OutError = Key + TEXT(".default is outside its limits."); return false; }
		if (Step <= 0) { OutError = Key + TEXT(".step must be above 0."); return false; }
		for (const TCHAR* Field : { TEXT("label"), TEXT("group") })
		{
			if (!ReadName(*Def, Field, Name)) { OutError = Key + TEXT(".") + Field + TEXT(" is missing."); return false; }
		}
		Out.Params.Add(Key, P);
	}

	for (const auto& Entry : (*VariantsObject)->Values)
	{
		const FString Name(*Entry.Key);
		const TSharedPtr<FJsonObject>* ChangesObject = nullptr;
		if (IsDefault(Name)) { OutError = TEXT("a variant cannot be named \"default\"."); return false; }
		if (!Entry.Value.IsValid() || !Entry.Value->TryGetObject(ChangesObject)) { OutError = Name + TEXT(" must be an object."); return false; }
		TLudicNames<double> Changes;
		for (const auto& Change : (*ChangesObject)->Values)
		{
			const FString Key(*Change.Key);
			const FParam* P = Out.Params.Find(Key);
			double Value = 0;
			if (!P) { OutError = Name + TEXT(".") + Key + TEXT(" is not in params."); return false; }
			if (!ReadNumber(*ChangesObject, Key, Name, Value, OutError)) { return false; }
			if (Value < P->Min || Value > P->Max) { OutError = Name + TEXT(".") + Key + TEXT(" is outside its limits."); return false; }
			Changes.Add(Key, Value);
		}
		Out.Variants.Add(Name, MoveTemp(Changes));
	}
	if (!Out.HasVariant(Out.ActiveVariant)) { OutError = TEXT("active_variant is not in variants."); return false; }
	return true;
}
