// three.js ships Emscripten bindings that construct JavaScript at runtime.
// Keep the pinned WASM and texture formats, but dispatch through static closures
// in the native bundle so workers can run with script-src 'wasm-unsafe-eval'.
export function nativeBasis(source) {
  const invoker = 'newFunc(Function,args)(...closureArgs)';
  const caller = 'newFunc(Function,params)(...args)';
  if (!source.includes(invoker) || !source.includes(caller)) throw Error('Review the updated Basis bindings for native CSP');
  return source.replace(invoker, `function(...values) {
    if (values.length !== argCount-2) throwBindingError('Wrong argument count for '+humanName);
    const cleanup=needsDestructorStack?[]:null;
    const start=isClassMethodFunc?1:2;
    const types=argTypes.slice(start);
    if(isClassMethodFunc) values.unshift(this);
    const wire=types.map((type,i)=>type.toWireType(cleanup,values[i]));
    const result=cppInvokerFunc(cppTargetFunc,...wire);
    if(cleanup) runDestructors(cleanup);
    else types.forEach((type,i)=>type.destructorFunction?.(wire[i]));
    if(returns) return argTypes[0].fromWireType(result);
  }`).replace(caller, `function(object,method,destructors,pointer) {
    const values=types.map(type=>{
      const value=type.readValueFromPointer(pointer);
      pointer+=type.argPackAdvance;
      return value;
    });
    const result=kind===1?Reflect.construct(method,values):method.apply(object,values);
    if(!retType.isVoid) return emval_returnValue(retType,destructors,result);
  }`);
}
