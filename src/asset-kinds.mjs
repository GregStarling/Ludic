/** What each kind of asset file is. */

const KINDS = {
  image: "png apng jpg jpeg jfif webp avif heic heif jxl jp2 gif bmp dib tga tif tiff exr hdr svg ico icns cur pcx iff pict pct qoi",
  texture: "ktx ktx2 dds basis astc pvr pkm crn vtf",
  source_art: "psd psb kra xcf ase aseprite blend blend1 ma mb max ztl spp sbs sbsar clip procreate ai afdesign afphoto",
  model: "glb gltf vrm fbx obj dae 3ds 3mf lwo dxf x3d usd usda usdc usdz stl ply abc vox",
  audio: "wav mp3 ogg oga opus flac aif aiff aifc m4a m4b aac ac3 wma amr caf au mka bank bnk fsb wem xwm adx mid midi mod xm it s3m",
  video: "mp4 m4v webm mov ogv avi mkv mpg mpeg m2v wmv flv 3gp bik bk2",
  font: "ttf ttc otf otc woff woff2 eot fnt fon bdf",
  engine_asset: "uasset umap",
};

const KIND_OF = new Map(Object.entries(KINDS).flatMap(([kind, list]) => list.split(" ").map((ext) => [`.${ext}`, kind])));

/** The kind of an asset, from its path or only its extension, or undefined for other files. */
export function assetKind(file) {
  // .mod files are music, but Go keeps its list of packages in one called go.mod.
  if (/(^|[\\/])go\.mod$/.test(file)) return undefined;
  return KIND_OF.get(/\.[^.\\/]*$/.exec(file)?.[0].toLowerCase());
}

/** Every known extension, without the dot. */
export const assetNames = [...KIND_OF.keys()].map((ext) => ext.slice(1));
