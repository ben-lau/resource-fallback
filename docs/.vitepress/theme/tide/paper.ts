/* A bound volume in camera space. The moving leaf rolls around an oblique
   cylinder. Its two sides carry different spreads, with a shared gutter. */
export function pressBook(target: HTMLCanvasElement, sheets: HTMLCanvasElement[]) {
  const context = target.getContext('webgl2', {
    alpha: true,
    depth: true,
    antialias: true,
    powerPreference: 'low-power',
    // Use the pre-rendered leaf poses when the browser only offers a slow context.
    failIfMajorPerformanceCaveat: true,
    premultipliedAlpha: true,
  });
  if (!context) return null;
  const gl = context;
  const vertex = `#version 300 es
 precision highp float;
 precision highp int;
 layout(location=0) in vec3 pos;
 uniform int leaf;
 uniform float turn,lean,aspect,lens;
 uniform vec2 tilt;
 out vec2 paper;
 out vec3 world;
 out float level,fold,arc;
 const float pi=3.14159265;
 mat2 rot(float angle){
  float s=sin(angle),c=cos(angle);
  return mat2(c,s,-s,c);
 }
 float crown(float x){
  float t=abs(x);
  return .093*(1.-exp(-t*13.))-.062*pow(t,1.7);
 }
 void main(){
  vec2 xy=vec2(pos.x,(pos.y-.5)*1.333333);
  paper=pos.xy;
  level=pos.z;
  float z=0.;
  arc=0.;
  float p=turn;
  float angle=(.695+lean)*(1.-smoothstep(.30,.825,p));
  vec2 axis=vec2(cos(angle),-sin(angle));
  float progress=mix(p,1.-(1.-p)*(1.-p),smoothstep(.32,.79,p));
  float s=dot(xy-vec2(1.-progress,-.6666667),axis);
  fold=s;
  if(leaf==2){
   if(s>0.){
    float r=.0005+.128*pow(max(0.,sin(p*pi)),.85)*(.38+1.05*smoothstep(.32,.69,p));
    float v=min(s/r,pi*(1.-.19*sin(pi*smoothstep(.38,.97,p))));
    float tail=max(0.,s-r*v);
    float travel=r*sin(v)+tail*cos(v);
    xy+=axis*(travel-s);
    z=r*(1.-cos(v))+tail*sin(v);
    arc=v;
   }
   z+=.003;
  }else if(leaf==3){
   z=-pos.z*.086;
   xy.x*=1.+.009*pos.z;
   xy.y*=1.+.014*pos.z;
   if(pos.z>.865){xy*=1.009;}
  }
  // The gutter belongs to the bound edge, not to the space above the spine.
  // On a turning leaf use the same unfolded coordinate as the printed shading.
  z+=crown(leaf==2 ? paper.x : xy.x);
  vec3 point=vec3(xy,z);
  float lift=sin(pi*smoothstep(.49,.90,p));
  point.yz=rot(-.326+.021*tilt.y+.20*lift)*point.yz;
  point.xz=rot(-.108+.034*tilt.x)*point.xz;
  point.xy=rot(.086-.008*tilt.x)*point.xy;
  world=point;
  gl_Position=vec4((point.xy+vec2(.018,.012-.06*lift))*vec2(lens/aspect,lens)*(1.-.066*lift),-point.z*.28,1.-point.z/5.4);
 }`;
  const fragment = `#version 300 es
 precision highp float;
 precision highp int;
 uniform sampler2D air,sea;
 uniform int leaf;
 uniform float turn,printed;
 in vec2 paper;
 in vec3 world;
 in float level,fold,arc;
 out vec4 colour;
 float sq(float x){return x*x;}
 void main(){
  if(leaf==3){
   float fibre=(sin(level*34.+paper.x*1.2)+.57*cos(level*52.+paper.y*.8))*(1.-smoothstep(.05,.25,fwidth(level)));
   vec3 edge=vec3(.878,.875,.84)+fibre*.097+.037*cos(level*22.);
   edge*=.88+.15*abs(paper.x);
   if(level>.865)edge=vec3(.035,.112,.202)+.043*smoothstep(.95,1.,level);
   colour=vec4(edge,1.);
   return;
  }
  bool over=leaf==2,verso=over&&!gl_FrontFacing;
  vec2 st=vec2(.5+.5*paper.x*(verso?-1.:1.),paper.y);
  vec3 first=texture(air,st).rgb;
  vec3 second=texture(sea,st).rgb;
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  vec3 light=normalize(vec3(-.52,.84,1.18));
  vec3 halfVector=normalize(light+normalize(vec3(0.,0.,5.4)-world));
  float spec=pow(max(dot(n,halfVector),0.),19.);
  float x=abs(paper.x);
  vec3 stock=vec3(.998,.986,.950);
  if(!over){
   float ruling=1.-smoothstep(.018,.049,abs(fract((paper.x+.68*paper.y)*22.)-.5));
   stock-=vec3(.056,.041,.023)*ruling;
  }
  vec3 ink=leaf==1||verso?mix(stock,second,printed):first;
  float exposure=.808+.22*max(0.,dot(n,light));
  float binding=1.-.43*exp(-x*41.)-.12*exp(-x*11.);
  float glint=.061*exp(-sq((x-.146)*9.))+.023*exp(-sq((x-.53)*5.));
  float shade=1.;
  if(leaf==1){
   float dist=max(fold,0.);
   float tail=.10+.17*smoothstep(.4,.75,turn);
   shade-=.39*exp(-sq((dist-.04)/tail))*(1.-smoothstep(.55,.95,turn));
   shade-=.32*exp(-sq((dist-.065)/.064))*(1.-smoothstep(.55,.92,turn));
   shade-=.085*(1.-smoothstep(.08,.85,x));
  }
  if(leaf==0){
   float sweep=smoothstep(.50,.98,turn);
   shade-=sweep*.54*exp(-sq((x-sweep*.94)/.23));
  }
  if(over&&arc>0.){
   float u=sin(arc*.5);
   exposure=mix(exposure,.71+.29*abs(dot(n,light)),u);
   glint+=.04*pow(u,3.)+.13*exp(-sq((arc-.57)/.41));
  }
  vec3 c=ink*exposure*shade*binding;
  c+=vec3(1.,1.,.996)*(glint+spec*.075)*mix(.83,.34,ink.g)*binding;
  c+=.013;
  colour=vec4(c,1.);
 }`;
  function compile(type: number, src: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed');
    return shader;
  }
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'Shader compilation failed');
  gl.useProgram(program);
  const loc = (name: string) => gl.getUniformLocation(program, name);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const name of ['leaf', 'turn', 'lean', 'aspect', 'tilt', 'lens', 'printed'])
    U[name] = loc(name);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  sheets.forEach((page, k) => {
    gl.activeTexture(gl.TEXTURE0 + k);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (ext)
      gl.texParameterf(
        gl.TEXTURE_2D,
        ext.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT), 4),
      );
    gl.uniform1i(loc(k ? 'sea' : 'air'), k);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0, 0, 0, 0);
  const coords: number[] = [],
    indices: number[] = [];
  function tile(n: number, m: number, make: (u: number, v: number) => number[]) {
    let start = coords.length / 3;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        coords.push(...make(i / n, j / m));
        if (i < n && j < m) {
          let k = start + j * (n + 1) + i;
          indices.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
        }
      }
  }
  function pageMesh(which: number) {
    const start = indices.length;
    if (which < 3)
      tile(which === 2 ? 108 : 84, which === 2 ? 120 : 4, (x, y) => [which === 0 ? -x : x, y, 0]);
    else {
      for (let side of [0, 1]) {
        tile(120, 12, (x, z) => [x * 2 - 1, side, z]);
        tile(2, 12, (y, z) => [side * 2 - 1, y, z]);
      }
    }
    const count = indices.length - start;
    return () => {
      gl.uniform1i(U.leaf, which);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start * 2);
    };
  }
  const draws = Array.from({ length: 4 }, (_, i) => pageMesh(i));
  const bind = (type: number, buffer: Float32Array | Uint16Array) => {
    gl.bindBuffer(type, gl.createBuffer());
    gl.bufferData(type, buffer, gl.STATIC_DRAW);
  };
  bind(gl.ARRAY_BUFFER, new Float32Array(coords));
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  bind(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
  return function draw(p: number, printed: number, x: number, y: number, lean: number) {
    const ratio = target.width / target.height;
    gl.viewport(0, 0, target.width, target.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.aspect, ratio);
    gl.uniform1f(U.lens, Math.min(1.135, ratio * 0.892));
    gl.uniform1f(U.turn, Math.max(0, Math.min(1, p)));
    gl.uniform1f(U.lean, lean);
    gl.uniform1f(U.printed, printed);
    gl.uniform2f(U.tilt, x, y);
    draws[3]();
    draws[0]();
    draws[1]();
    draws[2]();
  };
}

export function printSpread(img: HTMLImageElement, spread: number, english: boolean) {
  const out = document.createElement('canvas');
  out.width = 1536;
  out.height = 1024;
  const g = out.getContext('2d')!;
  g.drawImage(img, 0, 0, 1536, 1024);
  function type(text: string, x: number, y: number, font: string, color: string, track = 0) {
    g.fillStyle = color;
    g.font = font;
    for (const char of text) {
      g.fillText(char, x, y);
      x += g.measureText(char).width + track;
    }
    return x;
  }
  const ink = '#071d35',
    chalk = '#fffefa';
  if (!spread) {
    type('OCEAN JOURNAL', 64, 86, '600 23px Arial', ink, 4.7);
    type('N° 01', 521, 86, '23px Georgia', ink, 1);
    g.fillStyle = ink;
    g.fillRect(64, 107, 521, 2);
    const x = type('Tide', 52, 322, 'bold 280px "Times New Roman"', ink, -20);
    g.fillStyle = '#ff5225';
    g.beginPath();
    g.arc(x + 45, 299, 21, 0, Math.PI * 2);
    g.fill();
    type(english ? 'TIDE' : '潮 汐', 71, 394, '600 34px "Microsoft YaHei"', ink, 4);
    type(english ? 'BREACH' : '鲸 跃', 225, 394, '30px "Microsoft YaHei"', ink, 4);
    g.fillStyle = ink;
    g.fillRect(197, 369, 1.8, 27);
  } else {
    type('02', 68, 724, 'italic 36px Georgia', chalk);
    g.fillStyle = chalk;
    g.fillRect(127, 713, 103, 2);
    type(english ? 'UNDERWATER' : '水 面 之 下', 257, 724, '500 28px "Microsoft YaHei"', chalk, 2);
    type('Below', 55, 895, 'italic 192px "Times New Roman"', chalk, -8);
  }
  type(
    spread ? 'TIDE    /    OCEAN JOURNAL' : '01     /     ABOVE',
    69,
    970,
    '600 19px Arial',
    chalk,
    3,
  );
  type(spread ? '04' : '02', 1441, 970, '24px Georgia', chalk, 1);
  return out;
}
