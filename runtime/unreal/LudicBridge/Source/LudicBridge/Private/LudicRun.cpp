#include "LudicRun.h"

#include "Dom/JsonObject.h"
#include "LudicText.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

using namespace LudicText;

bool FLudicPlanStep::IsMet(const FLudicState& State) const
{
	const TPair<FString, FString>* Found = State.FindByPredicate([this](const TPair<FString, FString>& S) { return IsSame(S.Key, StateName); });
	if (!Found) { return false; }
	const bool bIsNumber = Found->Value.IsNumeric();
	const double Value = bIsNumber ? FCString::Atod(*Found->Value) : 0;
	if (Test == ETest::AtLeast) { return bIsNumber && Value >= Wanted->AsNumber(); }
	if (Test == ETest::AtMost) { return bIsNumber && Value <= Wanted->AsNumber(); }
	if (Wanted->Type == EJson::Number) { return bIsNumber && static_cast<float>(Value) == static_cast<float>(Wanted->AsNumber()); }
	if (Wanted->Type == EJson::Boolean) { return Found->Value == (Wanted->AsBool() ? TEXT("true") : TEXT("false")); }
	return Wanted->Type == EJson::String && IsSame(Found->Value, Quote(Wanted->AsString()));
}

bool FLudicPlanStep::EndsAt(const FString& Type) const
{
	if (IsSame(Event, TEXT("end"))) { return IsSame(Type, TEXT("attempt_win")) || IsSame(Type, TEXT("attempt_fail")); }
	return !Event.IsEmpty() && IsSame(Event, Type);
}

FString FLudicRun::ToJson(const FLudicState& State)
{
	return TEXT("{") + FString::JoinBy(State, TEXT(","), [](const TPair<FString, FString>& S) { return Quote(S.Key) + TEXT(":") + S.Value; }) + TEXT("}");
}

void FLudicRun::Begin(const FLudicState& State)
{
	AtEvent.Reset();
	const FLudicPlanStep* Step = Now();
	if (Step && Step->Test != FLudicPlanStep::ETest::None && Step->IsMet(State)) { Finish(TEXT("state"), true, ToJson(State), State); }
}

void FLudicRun::NoteEvent(const FString& Event, const FLudicState& State)
{
	const FLudicPlanStep* Step = Now();
	if (Phase == EPhase::Playing && Step && Step->EndsAt(Event) && AtEvent.IsEmpty())
	{
		AtEvent = ToJson(State);
		AtEventName = EndName(Event);
	}
}

void FLudicRun::Stepped(const FLudicState& State)
{
	const FLudicPlanStep* Step = Now();
	if (!Step) { return; }
	FramesInStep++;
	if (!AtEvent.IsEmpty())
	{
		const FString Name = AtEventName;
		const FString At = AtEvent;
		Finish(*Name, true, At, State);
	}
	else if (Step->Event.IsEmpty() && Step->Test == FLudicPlanStep::ETest::None)
	{
		if (FramesInStep >= Step->Frames) { Finish(TEXT("frames"), {}, ToJson(State), State); }
	}
	else if (Step->Test != FLudicPlanStep::ETest::None && Step->IsMet(State)) { Finish(TEXT("state"), true, ToJson(State), State); }
	else if (FramesInStep >= Step->MaxFrames) { Finish(TEXT("max_frames"), false, ToJson(State), State); }
}

void FLudicRun::FailStep(const FString& ErrorJson, const FLudicState& State)
{
	if (Phase != EPhase::Playing || IsOver()) { bFailed = true; return; }
	FramesInStep++; // The step in which it happened counts.
	Finish(TEXT("error"), false, ToJson(State), State, ErrorJson);
}

void FLudicRun::Finish(const TCHAR* EndedBy, TOptional<bool> Reached, const FString& StateJson, const FLudicState& State, const FString& ErrorJson)
{
	FString Whether = Reached.IsSet() ? FString::Printf(TEXT(",\"reached\":%s"), *Reached ? TEXT("true") : TEXT("false")) : FString();
	if (!ErrorJson.IsEmpty()) { Whether += TEXT(",\"error\":") + ErrorJson; }
	Done.Add(FString::Printf(TEXT("{\"step\":%d,\"frames\":%d,\"ended_by\":%s%s,\"state\":%s}"), Done.Num() + 1, FramesInStep, *Quote(EndedBy), *Whether, *StateJson));
	LastState = StateJson;
	FramesInStep = 0;
	AtEventName.Reset();
	bFailed |= Reached.IsSet() && !*Reached;
	Begin(State);
}

bool FLudicRun::Parse(const FString& Text, FLudicRun& Out, FString& OutError)
{
	TSharedPtr<FJsonObject> Root;
	const TArray<TSharedPtr<FJsonValue>>* List = nullptr;
	FString Version;
	if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Root) || !Root.IsValid() || !Root->TryGetStringField(TEXT("schema_version"), Version) ||
		Version != TEXT("1.0.0") || !Root->TryGetArrayField(TEXT("steps"), List) || List->IsEmpty())
	{
		OutError = TEXT("it needs \"schema_version\": \"1.0.0\" and a list named \"steps\"");
		return false;
	}
	int32 Seed = 0;
	if (Root->TryGetNumberField(TEXT("seed"), Seed)) { Out.Seed = Seed; }
	for (const TSharedPtr<FJsonValue>& Value : *List)
	{
		const auto Wrong = [&](const TCHAR* What)
		{
			OutError = FString::Printf(TEXT("step %d %s"), Out.Steps.Num() + 1, What);
			return false;
		};
		const TSharedPtr<FJsonObject>* Map = nullptr;
		if (!Value->TryGetObject(Map)) { return Wrong(TEXT("must be an object")); }
		FLudicPlanStep Step;
		const TSharedPtr<FJsonValue> Until = (*Map)->TryGetField(TEXT("until"));
		const bool bHasCount = Until ? (*Map)->TryGetNumberField(TEXT("max_frames"), Step.MaxFrames) : (*Map)->TryGetNumberField(TEXT("frames"), Step.Frames);
		if (!bHasCount || Step.MaxFrames + Step.Frames < 1) { return Wrong(TEXT("needs frames, or until with max_frames")); }
		const TSharedPtr<FJsonObject>* Test = nullptr;
		if (Until && Until->Type == EJson::String) { Step.Event = EventName(Until->AsString()); }
		else if (Until && Until->TryGetObject(Test))
		{
			if (!(*Test)->TryGetStringField(TEXT("state"), Step.StateName)) { return Wrong(TEXT("has an until without the name of a state")); }
			const TPair<const TCHAR*, FLudicPlanStep::ETest> Tests[] = { { TEXT("equals"), FLudicPlanStep::ETest::Equals }, { TEXT("at_least"), FLudicPlanStep::ETest::AtLeast }, { TEXT("at_most"), FLudicPlanStep::ETest::AtMost } };
			for (const auto& [Name, Kind] : Tests)
			{
				if (Step.Test != FLudicPlanStep::ETest::None || !(*Test)->HasField(Name)) { continue; }
				Step.Test = Kind;
				Step.Wanted = (*Test)->TryGetField(Name);
				if (Kind != FLudicPlanStep::ETest::Equals && Step.Wanted->Type != EJson::Number) { return Wrong(TEXT("has an at_least or at_most that is not a number")); }
			}
			if (Step.Test == FLudicPlanStep::ETest::None) { return Wrong(TEXT("has an until without equals, at_least or at_most")); }
		}
		else if (Until) { return Wrong(TEXT("has an until that is neither an event nor a state")); }
		const TSharedPtr<FJsonObject>* Inputs = nullptr;
		if ((*Map)->TryGetObjectField(TEXT("inputs"), Inputs))
		{
			for (const auto& Input : (*Inputs)->Values)
			{
				double Number = 0;
				if (!Input.Value->TryGetNumber(Number)) { return Wrong(TEXT("has an input that is not a number")); }
				Step.Inputs.Add(FString(*Input.Key), static_cast<float>(Number));
			}
		}
		Out.Steps.Add(MoveTemp(Step));
	}
	return true;
}
