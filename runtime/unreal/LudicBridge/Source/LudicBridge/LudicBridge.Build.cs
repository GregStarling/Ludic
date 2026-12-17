using UnrealBuildTool;

public class LudicBridge : ModuleRules
{
	public LudicBridge(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new string[] { "Core", "CoreUObject", "Engine", "InputCore" });
		PrivateDependencyModuleNames.AddRange(new string[] { "ApplicationCore", "HTTP", "ImageCore", "ImageWrapper", "Json", "RHI", "Slate", "SlateCore" });

		// Puts both files next to a packaged game as plain files, so nobody has to edit the packaging settings.
		if (Target.ProjectFile == null) return;
		string Folder = System.IO.Path.Combine(Target.ProjectFile.Directory.FullName, "Content", "Ludic");
		// "ludic build" writes the stamp right before it makes a build. The editor always has the tuning controls.
		string Stamp = System.IO.Path.Combine(Folder, "ludic.build.json");
		bool bRelease = Target.Type != TargetType.Editor && System.IO.File.Exists(Stamp) &&
			System.Text.RegularExpressions.Regex.IsMatch(System.IO.File.ReadAllText(Stamp), "\"release\"\\s*:\\s*true");
		PublicDefinitions.Add("LUDIC_RELEASE=" + (bRelease ? "1" : "0"));
		foreach (string Name in new string[] { "ludic.tuning.json", "ludic.build.json" })
		{
			// In full, because a game can be called Path or File.
			string Source = System.IO.Path.Combine(Folder, Name);
			ExternalDependencies.Add(Source); // Look again when the file appears or goes away.
			// A release has its values in the stamp.
			if (bRelease && Name == "ludic.tuning.json") continue;
			if (System.IO.File.Exists(Source)) RuntimeDependencies.Add("$(ProjectDir)/Content/Ludic/" + Name, StagedFileType.NonUFS);
		}
	}
}
