// Run with Node 24 and Java 25. Exercise the actual selection loop emitted by the patch.
const test=require("node:test");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),cp=require("node:child_process");
test("static atlas batches cover every sprite once, in order, even for oversized entries",()=>{
  const patch=fs.readFileSync(require.resolve("../scripts/patch-pack-rendering.js"),"utf8");
  const loop=patch.slice(patch.indexOf("final int limit = 128;"),patch.indexOf("      this.uploadAnimationFrames();",patch.indexOf("final int limit = 128;")));
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"atlas-"));
  try{
    const java=`import java.util.*;
    class BatchTest {
      record SpriteContents(int width,int height){SpriteContents contents(){return this;}}
      int mipLevelCount=2, device, sampler, spriteUboSize, uboBlockSize, cursor;
      void blitStaticBatch(int device,int sampler,List<SpriteContents> sprites,int start,int end,int a,int b){
        if(cursor!=start || end<=start || end-start>128)throw new AssertionError("coverage");
        cursor=end;
      }
      void check(List<SpriteContents> staticSprites,int expected,long expectedPeak){
        cursor=0;
        ${loop}
        if(cursor!=staticSprites.size() || batches!=expected || peak!=expectedPeak)
          throw new AssertionError("count="+cursor+" batches="+batches+" peak="+peak);
      }
      public static void main(String[] args){
        var t=new BatchTest();
        t.check(List.of(),0,0);
        t.check(Collections.nCopies(1024,new SpriteContents(16,16)),8,163840);
        t.check(Collections.nCopies(1024,new SpriteContents(128,128)),21,4177920);
        t.check(List.of(new SpriteContents(16,16),new SpriteContents(1024,1024),new SpriteContents(16,16)),3,5242880);
      }
    }`;
    const file=path.join(tmp,"BatchTest.java");
    fs.writeFileSync(file,java);
    cp.execFileSync("java",[file],{timeout:30000});
  }finally{fs.rmSync(path.join(tmp,"BatchTest.java"),{force:true});fs.rmdirSync(tmp);}
});
