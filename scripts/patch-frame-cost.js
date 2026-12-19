"use strict";
const fs = require("node:fs");
const root = process.argv[2];
const client = "game/src/main/java/net/minecraft/client/";
const renderer = client + "renderer/";
const web = "platform-teavm/src/main/java/net/lax1dude/eaglercraft/v1_8/internal/";
function edit(file, changes) {
  const path = root + "/" + file + ".java";
  let s = fs.readFileSync(path,"utf8").replaceAll("\r\n","\n");
  for (const [from,to] of changes) {
    if (s.split(from).length !== 2) throw Error(file + ": " + from);
    s = s.replace(from, () => to);
  }
  fs.writeFileSync(path,s);
}

// A screen can save repeatedly inside input dispatch. Preserve the immediate
// profile backup, then commit only the last complete snapshot outside dispatch.
// The mounted VFS writes the entire value in one readwrite transaction. Avoid
// java.io's suspending exists/temp/rename sequence on browser options saves.
const hosted = "net.lax1dude.eaglercraft.v1_8.minecraft.EaglerHosted";
edit("game/src/main/java/net/lax1dude/eaglercraft/v1_8/minecraft/EaglerHosted", [
  ["public class EaglerHosted {",`public class EaglerHosted {
   public static java.util.function.BiConsumer<String, byte[]> browserOptionsWriter;`]
]);
edit(web+"teavm/EaglerVirtualFilesystem",[
  ["this.fs = fs;",`this.fs = fs;
      if (!fs.isRamdisk()) {
         ${hosted}.browserOptionsWriter = (path, bytes) -> writeAll(key(normalize(path)), bytes, bytes.length);
      }`]
]);
edit(client+"Options",[
  ["public void save() {",`private String pendingOptions;
   private String committedOptions;
   private boolean dispatchingInput;
   void beginBrowserInput() { this.dispatchingInput = true; }
   void finishBrowserInput() {
      this.dispatchingInput = false;
      if (this.pendingOptions != null) {
         String snapshot = this.pendingOptions;
         this.pendingOptions = null;
         this.commitBrowserOptions(snapshot);
      }
   }
   private void commitBrowserOptions(String snapshot) {
      if (snapshot.equals(this.committedOptions)) return;
      try {
         ${hosted}.browserOptionsWriter.accept(this.optionsFile.getPath(), snapshot.getBytes(StandardCharsets.UTF_8));
         this.committedOptions = snapshot;
      } catch (Exception ex) {
         LOGGER.error("Browser options commit failed. Keeping the profile backup.", ex);
      }
   }

   public void save() {`],
  ["if (!writeOptionsFile(this.optionsFile, optionsText)) {",`if (${hosted}.browserOptionsWriter != null) {
         net.lax1dude.eaglercraft.v1_8.EagRuntime.setStorage("g", compressedOptions);
         if (this.dispatchingInput) this.pendingOptions = optionsText;
         else this.commitBrowserOptions(optionsText);
         this.broadcastOptions();
         return;
      }
      if (!writeOptionsFile(this.optionsFile, optionsText)) {`]
]);
edit(client+"Minecraft",[
  ["// Eagler input seam: dispatch queued events (filled during pollEvents)",`this.options.beginBrowserInput();
                     try {
                     // Eagler input seam: dispatch queued events (filled during pollEvents)`],
  ["// Eagler SP control plane pump",`} finally {
                        this.options.finishBrowserInput();
                     }
                     // Eagler SP control plane pump`]
]);

// Preserve the exact half-block expansion without constructing temporary boxes.
// Keep the special fallback and the leash union on their original slow paths.
edit(renderer+"culling/Frustum",[
  ["public boolean isVisible(final AABB bb) {",`public boolean visibleBounds(double x, double y, double z, double X, double Y, double Z) {
      int result = this.cubeInFrustum(x, y, z, X, Y, Z);
      return result == -2 || result == -1;
   }

   public boolean isVisible(final AABB bb) {`]
]);
edit(renderer+"entity/EntityRenderer",[
  ["AABB boundingBox = this.getBoundingBoxForCulling(entity).inflate(0.5);",`AABB bounds = this.getBoundingBoxForCulling(entity);
      double x = bounds.minX - 0.5, y = bounds.minY - 0.5, z = bounds.minZ - 0.5;
      double X = bounds.maxX + 0.5, Y = bounds.maxY + 0.5, Z = bounds.maxZ + 0.5;`],
  ["if (boundingBox.hasNaN() || boundingBox.getSize() == 0.0) {", "if (bounds.hasNaN() || (X == x && Y == y && Z == z)) {"],
  ["boundingBox = new AABB(entity.getX() - 2.0, entity.getY() - 2.0, entity.getZ() - 2.0, entity.getX() + 2.0, entity.getY() + 2.0, entity.getZ() + 2.0);",`x = entity.getX() - 2.0; y = entity.getY() - 2.0; z = entity.getZ() - 2.0;
         X = entity.getX() + 2.0; Y = entity.getY() + 2.0; Z = entity.getZ() + 2.0;`],
  ["if (culler.isVisible(boundingBox)) {","if (culler.visibleBounds(x, y, z, X, Y, Z)) {"],
  ["boundingBox.minmax(leasherBox)","new AABB(x, y, z, X, Y, Z).minmax(leasherBox)"]
]);
edit(renderer+"extract/LevelExtractor",[
  ["RenderRegionCache cache = new RenderRegionCache();","RenderRegionCache cache = null;"],
  ["this.levelRenderState\n                  .sectionUpdateRenderStates", "if (cache == null) cache = new RenderRegionCache();\n               this.levelRenderState\n                  .sectionUpdateRenderStates"],
  ["PoseStack poseStack = new PoseStack();", "PoseStack poseStack = null;\n      long visibilityTime = Util.getMillis();"],
  ["section.getVisibility(Util.getMillis())","section.getVisibility(visibilityTime)"],
  ["poseStack.pushPose();","if (poseStack == null) poseStack = new PoseStack();\n                  poseStack.pushPose();"],
  [`AABB renderBounds = AABB.unitCubeFromLowerCorner(Vec3.atLowerCornerOf(blockPos)).inflate(0.5);
               if (!frustum.isVisible(renderBounds)) {`,`if (!frustum.visibleBounds(blockPos.getX() - 0.5, blockPos.getY() - 0.5, blockPos.getZ() - 0.5,
                     blockPos.getX() + 1.5, blockPos.getY() + 1.5, blockPos.getZ() + 1.5)) {`],
  ["this.level.forEachEntityForRendering(entityBounds, entity -> {",`this.lastEntitySection = Long.MIN_VALUE;
      this.entityVisibilityTime = Util.getMillis();
      this.level.forEachEntityForRendering(entityBounds, entity -> {`],
  ["if (this.isEntityVisible(entity, frustum, camX, camY, camZ)", "if (this.visibleInCurrentFrame(entity, frustum, camX, camY, camZ)"],
  ["public boolean isEntityVisible(final Entity entity,",`private long lastEntitySection, entityVisibilityTime;
   private boolean lastSectionReady;
   private boolean visibleInCurrentFrame(Entity entity, Frustum frustum, double x, double y, double z) {
      if (!this.levelRenderer.entityRenderDispatcher().shouldRender(entity, frustum, x, y, z)
            && (this.minecraft.player == null || !entity.hasIndirectPassenger(this.minecraft.player))) return false;
      BlockPos pos = entity.blockPosition();
      if (this.level.isOutsideBuildHeight(pos.getY())) return true;
      long key = SectionPos.asLong(pos);
      if (key != this.lastEntitySection || key == Long.MIN_VALUE) {
         this.lastEntitySection = key;
         this.lastSectionReady = this.levelRenderer.isSectionCompiledAndVisible(pos, this.entityVisibilityTime);
      }
      return this.lastSectionReady;
   }

   public boolean isEntityVisible(final Entity entity,`]
]);
edit(renderer+"LevelRenderer",[
  ["public boolean isSectionCompiledAndVisible(final BlockPos blockPos) {",`public boolean isSectionCompiledAndVisible(final BlockPos blockPos) {
      return this.isSectionCompiledAndVisible(blockPos, Util.getMillis());
   }

   public boolean isSectionCompiledAndVisible(final BlockPos blockPos, long frameMillis) {`],
  ["renderSection.getVisibility(Util.getMillis())","renderSection.getVisibility(frameMillis)"],
  ["int resortsLeftx = Math.max(this.visibleSections.size() / 8, 15);","int resortsLeftx = Math.min(this.visibleSections.size(), Math.max(this.visibleSections.size() / 8, 15));"],
  ["pointOfView.set(cameraPos, section.getSectionNode());",`if (!section.hasTranslucentGeometry() || section.transparencyResortingScheduled()) return;
      pointOfView.set(cameraPos, section.getSectionNode());`],
  ["(resortBecauseBlockPosChanged || pointOfViewChanged) && !section.transparencyResortingScheduled() && section.hasTranslucentGeometry()","resortBecauseBlockPosChanged || pointOfViewChanged"],
  ["getRenderSectionSlice(sectionMesh, layer);","getRenderSectionSlice(sectionMesh, layer, draw.hasCustomIndexBuffer());"]
]);
edit(renderer+"chunk/SectionRenderDispatcher",[
  ["SectionRenderDispatcher.SectionUberBuffers uberBuffers = this.chunkUberBuffers.get(layer);\n      TlsfAllocator.Allocation vertexSlice",`return this.getRenderSectionSlice(sectionMesh, layer, true);
   }

   public SectionRenderDispatcher.@Nullable RenderSectionBufferSlice getRenderSectionSlice(
         SectionMesh sectionMesh, ChunkSectionLayer layer, boolean customIndex) {
      SectionRenderDispatcher.SectionUberBuffers uberBuffers = this.chunkUberBuffers.get(layer);
      TlsfAllocator.Allocation vertexSlice`],
  ["indexSlice = uberBuffers.indexBuffer.getAllocation(sectionMesh);","indexSlice = customIndex ? uberBuffers.indexBuffer.getAllocation(sectionMesh) : null;"]
]);
edit(renderer+"chunk/ChunkSectionsToRender",[
  ["ChunkSectionLayer[] layers = group.layers();",""],
  ["RenderSystem.AutoStorageIndexBuffer autoIndices =",`ChunkSectionLayer[] layers = group.layers();
      boolean nonempty = false;
      for (ChunkSectionLayer layer : layers) {
         if (!this.drawGroupsPerLayer.get(layer).isEmpty()) { nonempty = true; break; }
      }
      if (!nonempty) return;
      RenderSystem.AutoStorageIndexBuffer autoIndices =`],
  ["renderPass.setPipeline(wireframe", "if (this.drawGroupsPerLayer.get(layer).isEmpty()) continue;\n            renderPass.setPipeline(wireframe"]
]);
// Terrain reuses the same full buffers and base offsets across many frames.
// Keep the GL attribute pointers in a bounded set of VAOs. A collision can
// only replace an entry, never alias geometry. Always rebind element buffers.
edit(web+"webgl2/WebGL2Buffer",[
  ["private boolean closed;",`WebGL2VertexArray sectionOwner;
    private boolean closed;`],
  ["this.gl.deleteBuffer(this.handle);",`if (sectionOwner != null) {
                sectionOwner.releaseSections(this);
                sectionOwner = null;
            }
            this.gl.deleteBuffer(this.handle);`]
]);
edit(web+"webgl2/WebGL2VertexArray",[
  ["Layout[] layout;",`Layout[] layout;
        WebGL2Buffer sectionVertex, sectionIndex;`],
  ["private void setupCombinedAttributes(",`private final Entry[] sections = new Entry[128];

    void releaseSections(WebGL2Buffer buffer) {
        for (int i = 0; i < sections.length; ++i) {
            Entry entry = sections[i];
            if (entry != null && (entry.sectionVertex == buffer || entry.sectionIndex == buffer)) {
                gl.deleteVertexArray(entry.id);
                sections[i] = null;
            }
        }
    }

    Entry bindSection(VertexFormat[] formats, GpuBufferSlice[] slices, int base,
                      WebGL2Buffer indices) {
        if (formats.length == 0 || formats[0] == null || slices[0].offset() != 0)
            return bindVertexArray(formats, slices, base, null);
        for (int i = 1; i < formats.length; ++i)
            if (formats[i] != null) return bindVertexArray(formats, slices, base, null);

        WebGL2Buffer vertex = (WebGL2Buffer)slices[0].buffer();
        int slot = ((base ^ System.identityHashCode(vertex)) * 0x9e3779b9) >>> 25;
        Entry entry = sections[slot];
        if (entry != null && entry.lastVertexBindings != formats) {
            gl.deleteVertexArray(entry.id);
            sections[slot] = entry = null;
        }
        boolean fresh = entry == null;
        if (fresh) sections[slot] = entry = new Entry(gl.createVertexArray());
        gl.bindVertexArray(entry.id);
        if (fresh || entry.sectionVertex != vertex || entry.lastBaseVertex != base) {
            setupCombinedAttributes(entry, formats, fresh, slices, base);
            entry.lastVertexBindings = formats;
            entry.lastBaseVertex = base;
            entry.sectionVertex = vertex;
            vertex.sectionOwner = this;
        }
        entry.sectionIndex = indices;
        if (indices != null) indices.sectionOwner = this;
        return entry;
    }

    private void setupCombinedAttributes(`]
]);
edit(web+"webgl2/WebGL2CommandEncoder",[
  ["if (renderPass.vertexBufferDirty) {",`if (uniformArgument instanceof GpuBufferSlice[] && draw.slot() == 0) {
                this.lastVertexArray = this.device.vertexArrayCache().bindSection(
                    renderPass.pipeline.info().getVertexFormatBindings(), renderPass.vertexBuffers,
                    draw.baseVertex(), (WebGL2Buffer)renderPass.indexBuffer);
                renderPass.vertexBufferDirty = false;
            } else if (renderPass.vertexBufferDirty) {`],
  ["this.gl.drawElementsInstanced(mode, drawCount, WebGL2Const.toGl(indexType), firstIndex * indexType.bytes, instanceCount);",
   `if (instanceCount == 1) {
                this.gl.drawElements(mode, drawCount, WebGL2Const.toGl(indexType), firstIndex * indexType.bytes);
            } else {
                this.gl.drawElementsInstanced(mode, drawCount, WebGL2Const.toGl(indexType), firstIndex * indexType.bytes, instanceCount);
            }`]
]);
