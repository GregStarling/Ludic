using UnrealBuildTool;

public class LudicBridgeTest : ModuleRules
{
	public LudicBridgeTest(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PrivateDependencyModuleNames.AddRange(new string[] { "Core", "CoreUObject", "Engine", "InputCore", "LudicBridge", "Slate", "SlateCore" });
	}
}
