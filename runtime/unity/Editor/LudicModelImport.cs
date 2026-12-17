using System.IO;
using System.Text;
using UnityEditor;

namespace Ludic.EditorTools
{
    /// <summary>
    /// Gives new Blender models a parent object with scale 1 and no rotation. Without this, Unity puts
    /// Blender's 270 degree turn on the object your scripts move. Runs only on a model's first import, so
    /// your own import settings are kept. Delete this file to turn it off.
    /// </summary>
    public class LudicModelImport : AssetPostprocessor
    {
        private void OnPreprocessModel()
        {
            var importer = (ModelImporter)assetImporter;
            if (importer.importSettingsMissing && IsFromBlender(assetPath)) importer.preserveHierarchy = true;
        }

        private static bool IsFromBlender(string file)
        {
            if (!file.EndsWith(".fbx", System.StringComparison.OrdinalIgnoreCase)) return false;
            var start = new byte[4096];
            using (FileStream stream = File.OpenRead(file))
            {
                int length = stream.Read(start, 0, start.Length);
                return Encoding.ASCII.GetString(start, 0, length).Contains("Blender");
            }
        }
    }
}
