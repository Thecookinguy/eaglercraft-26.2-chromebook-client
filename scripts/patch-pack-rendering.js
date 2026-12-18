"use strict";
// Applied to the pinned 26.2 sources after the distance patch.
const fs = require("node:fs");
const root = process.argv[2];
const client = "game/src/main/java/net/minecraft/client/renderer/";
function edit(file, changes) {
  const path = root + "/" + file + ".java";
  let code = fs.readFileSync(path,"utf8").replaceAll("\r\n","\n");
  for (const [from,to] of changes) {
    if (code.split(from).length !== 2) throw Error(file + ": " + from);
    code = code.replace(from, () => to);
  }
  fs.writeFileSync(path,code);
}
const flag = "net.lax1dude.eaglercraft.v1_8.minecraft.EaglerHosted.fastPackRendering";
edit("game/src/main/java/net/lax1dude/eaglercraft/v1_8/minecraft/EaglerHosted", [
  ["public class EaglerHosted {","public class EaglerHosted {\n   public static boolean fastPackRendering;"]
]);
edit("platform-teavm/src/main/java/net/lax1dude/eaglercraft/v1_8/internal/teavm/ClientMain", [
  ["private static native boolean getPerfDebugFlag();",`private static native boolean getPerfDebugFlag();

   @JSBody(params = {}, script = "var p=new URLSearchParams(location.search),m=p.get('packmode');return m==='fast'||(m!=='full'&&p.get('profile')==='lite');")
   private static native boolean fastPackRendering();`],
  ["net.lax1dude.eaglercraft.v1_8.minecraft.EaglerClientPerf.setEnabled(getPerfDebugFlag());",
   `net.lax1dude.eaglercraft.v1_8.minecraft.EaglerClientPerf.setEnabled(getPerfDebugFlag());
            ${flag} = fastPackRendering();`]
]);
// The baked model owns its bounds, so switching resource packs discards the cache.
// Only a single cuboid in GROUND context has a fixed transform here.
edit(client+"item/CuboidItemModelWrapper", [
  ["private final QuadCollection quads;",`private final QuadCollection quads;
   net.minecraft.world.phys.@Nullable AABB groundBounds;`],
  ["layer.prepareQuadList().addAll(this.quads.getAll());","layer.useBakedGeometry(this, this.quads.getAll());"]
]);
edit(client+"item/ItemStackRenderState", [
  ["AABB.Builder collector = new AABB.Builder();",`CuboidItemModelWrapper fixed = this.activeLayerCount == 1 && this.displayContext == ItemDisplayContext.GROUND
            ? this.layers[0].bakedOwner : null;
      if (fixed != null && fixed.groundBounds != null) return this.cachedModelBoundingBox = fixed.groundBounds;
      AABB.Builder collector = new AABB.Builder();`],
  ["this.cachedModelBoundingBox = aabb;", "if (fixed != null) fixed.groundBounds = aabb;\n      this.cachedModelBoundingBox = aabb;"],
  ["private final List<BakedQuad> quads = new ArrayList<>();",`private final List<BakedQuad> quads = new ArrayList<>();
      private @Nullable CuboidItemModelWrapper bakedOwner;
      private @Nullable List<BakedQuad> bakedQuads;
      void useBakedGeometry(CuboidItemModelWrapper model, List<BakedQuad> geometry) {
         this.bakedOwner = model;
         this.bakedQuads = geometry;
      }`],
  ["this.quads.clear();","this.bakedOwner = null;\n         this.bakedQuads = null;\n         this.quads.clear();"],
  ["return this.quads;",`if (this.bakedQuads != null) {
            this.quads.addAll(this.bakedQuads);
            this.bakedQuads = null;
            this.bakedOwner = null;
         }
         return this.quads;`],
  ["tints, this.quads, this.foilType","tints, this.bakedQuads != null ? this.bakedQuads : this.quads, this.foilType"]
]);
// Keep at least one visible copy of every dropped stack and leave other entities alone.
edit(client+"entity/ItemEntityRenderer",[
  ["state.extractItemGroupRenderState(entity, entity.getItem(), this.itemModelResolver);",`state.extractItemGroupRenderState(entity, entity.getItem(), this.itemModelResolver);
      if (${flag} && state.count > 1) {
         if (state.distanceToCameraSq > 24.0 * 24.0) state.count = 1;
         else if (state.distanceToCameraSq > 12.0 * 12.0) state.count = Math.min(2, state.count);
      }`]
]);
// Preserve every animation frame and its duration. Fast mode omits intermediate blends.
edit(client+"texture/SpriteContents",[
  ["frameRowSize, metadata.interpolatedFrames());",`frameRowSize, !${flag} && metadata.interpolatedFrames());`]
]);
// Collect dirty sprites once per tick, preserving atlas order across mip levels.
edit(client+"texture/TextureAtlas",[
  ["private List<SpriteContents.AnimationState> animatedTexturesStates = List.of();",`private List<SpriteContents.AnimationState> animatedTexturesStates = List.of();
   private SpriteContents.AnimationState[] pendingSprites = new SpriteContents.AnimationState[0];`],
  ["this.animatedTexturesStates = animationStates.build();",`this.animatedTexturesStates = animationStates.build();
         this.pendingSprites = new SpriteContents.AnimationState[this.animatedTexturesStates.size()];`],
  ["if (this.animatedTexturesStates.stream().anyMatch(SpriteContents.AnimationState::needsToDraw)) {",`int count = 0;
      for (int i = 0; i < this.animatedTexturesStates.size(); ++i) {
         SpriteContents.AnimationState state = this.animatedTexturesStates.get(i);
         if (state.needsToDraw()) this.pendingSprites[count++] = state;
      }
      if (count > 0) {`],
  [`for (SpriteContents.AnimationState animationState : this.animatedTexturesStates) {
                  if (animationState.needsToDraw()) {
                     animationState.drawToAtlas(renderPass, animationState.getDrawUbo(level));
                  }
               }`,`for (int i = 0; i < count; ++i) {
                  SpriteContents.AnimationState state = this.pendingSprites[i];
                  state.drawToAtlas(renderPass, state.getDrawUbo(level));
               }`],
  ["this.animatedTexturesStates = List.of();", "this.pendingSprites = new SpriteContents.AnimationState[0];\n      this.animatedTexturesStates = List.of();"]
]);
