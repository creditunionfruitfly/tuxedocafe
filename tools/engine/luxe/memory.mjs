/** Install in Playwright before navigation. Estimate live WebGL allocations at
 * the API boundary, including compressed mip chains, morph arrays and MSAA.
 * No timing-path queries on draws or binds. Excludes native/driver overhead,
 * image decode buffers, audio, browser compositor and default framebuffer.
 * Heap is reported separately in profile.mjs. Units are decimal MB.
 */
export function measureWebGL() {
  const GL = globalThis.WebGL2RenderingContext;
  const bytes = new WeakMap(), totals = { buffers:0, textures:0, targets:0 };
  const unknown = new Set();
  let peak = 0;
  const sum = () => totals.buffers + totals.textures + totals.targets;
  function record(kind, object, size, level='all') {
    if (!object) return;
    const old = bytes.get(object) ?? new Map();
    totals[kind] += size - (old.get(level) ?? 0);
    old.set(level,size); bytes.set(object,old);
    peak = Math.max(peak, sum());
  }
  function hook(name, inspect) {
    const original = GL.prototype[name];
    GL.prototype[name] = function (...args) {
      const result = original.apply(this,args);
      inspect(this,...args);
      return result;
    };
  }
  for (const [name,kind] of [['Buffer','buffers'],['Texture','textures'],['Renderbuffer','targets']]) {
    hook('delete'+name, (_,object) => {
      for (const size of bytes.get(object)?.values() ?? []) totals[kind] -= size;
      bytes.delete(object);
    });
  }
  hook('bufferData',(gl,target,data,usage,offset=0,length=0)=>{
    const binding = target === GL.ARRAY_BUFFER ? GL.ARRAY_BUFFER_BINDING :
      target === GL.ELEMENT_ARRAY_BUFFER ? GL.ELEMENT_ARRAY_BUFFER_BINDING : GL.UNIFORM_BUFFER_BINDING;
    record('buffers',gl.getParameter(binding),typeof data==='number' ? data :
      length ? length * data.BYTES_PER_ELEMENT : data.byteLength - offset * (data.BYTES_PER_ELEMENT ?? 1));
  });
  // WebGL sized formats used by the renderer. Assume 4 bytes for unknowns
  // and report those enums instead of silently treating the estimate as exact.
  const pixelBytes = new Map([
    [GL.R8,1],[GL.R16F,2],[GL.RG8,2],[GL.RG16F,4],[GL.R32F,4],[GL.RG32F,8],
    [GL.RGBA,4],[GL.RGBA8,4],[GL.SRGB8_ALPHA8,4],[GL.RGBA16F,8],[GL.RGBA32F,16],
    [GL.DEPTH_COMPONENT16,2],[GL.DEPTH_COMPONENT24,4],[GL.DEPTH_COMPONENT32F,4],[GL.DEPTH24_STENCIL8,4],
  ]);
  function plane(format,w,h) {
    if (pixelBytes.has(format)) return pixelBytes.get(format)*w*h;
    // BC1/3/7, ETC1/ETC2 and ASTC 4x4. One full block for small mips.
    const blocks = Math.ceil(w/4)*Math.ceil(h/4);
    if ([0x83f0,0x83f1,0x8c4c,0x8c4d,0x8d64,0x9274,0x9275].includes(format)) return 8*blocks;
    if ([0x83f2,0x83f3,0x8c4e,0x8c4f,0x8e8c,0x8e8d,0x9278,0x9279,0x93b0,0x93d0].includes(format)) return 16*blocks;
    unknown.add(format.toString(16));
    return 4*w*h;
  }
  function texture(gl,target,levels,format,w,h,d=1,key='all') {
    const volume = target===GL.TEXTURE_3D, array = target===GL.TEXTURE_2D_ARRAY;
    const binding = volume ? GL.TEXTURE_BINDING_3D : array ? GL.TEXTURE_BINDING_2D_ARRAY :
      target===GL.TEXTURE_2D ? GL.TEXTURE_BINDING_2D : GL.TEXTURE_BINDING_CUBE_MAP;
    let total = 0;
    for(let i=0;i<levels;i++){
      total += d*plane(format,w,h);
      w=Math.max(w>>1,1); h=Math.max(h>>1,1);
      if(volume) d=Math.max(d>>1,1);
    }
    record('textures',gl.getParameter(binding),total*(target===GL.TEXTURE_CUBE_MAP ? 6 : 1),key);
  }
  hook('texStorage2D',texture); hook('texStorage3D',texture);
  for(const name of ['texImage2D','texImage3D','compressedTexImage2D','compressedTexImage3D']){
    hook(name,(gl,target,level,format,w,h,d)=>{
      if(typeof d==='object' && d) { w=d.width; h=d.height; }
      texture(gl,target,1,format,w,h,name.endsWith('3D')?d:1,target+':'+level);
    });
  }
  const targetBytes = (gl,target,samples,format,w,h) =>
    record('targets',gl.getParameter(GL.RENDERBUFFER_BINDING),Math.max(1,samples)*plane(format,w,h));
  hook('renderbufferStorageMultisample',targetBytes);
  hook('renderbufferStorage',(gl,target,...args)=>targetBytes(gl,target,1,...args));
  globalThis.webGLMemory = () => {
    const mb = n => Math.round(n/1e5)/10;
    const snapshot = { liveMB:mb(sum()), peakMB:mb(peak), bufferMB:mb(totals.buffers),
      textureMB:mb(totals.textures), renderbufferMB:mb(totals.targets), unpriced:[...unknown] };
    peak=sum();
    return snapshot;
  };
}
