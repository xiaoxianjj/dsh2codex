window.__ModuleLoader__.load({id:'dsh-codex-mcp',factory(require){
  const {createElement:h,useEffect,useState}=require('react')
  const css=`
  .dcm{height:100%;width:100%;min-width:0;overflow:auto;color:inherit;font-size:14px;--line:color-mix(in srgb,currentColor 13%,transparent);--muted:color-mix(in srgb,currentColor 66%,transparent);--tint:color-mix(in srgb,currentColor 5%,transparent);--ok:#19845d}
  .dcm *{box-sizing:border-box}
  .dcm main{max-width:706px;margin:auto;padding:clamp(28px,9vh,88px) clamp(18px,5vw,54px)}
  .dcm h1,.dcm h2,.dcm p{margin:0}
  .dcm h1{font-size:26px;letter-spacing:-.7px;line-height:1.2;font-weight:650}
  .dcm h2{font-size:15px;font-weight:600}
  .dcm .dc-head,.dcm .dc-bar,.dcm .dc-item,.dcm .dc-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .dcm .dc-head{margin-bottom:32px}
  .dcm .dc-bar{justify-content:space-between;gap:8px}
  .dcm .dc-icon{display:grid;place-items:center;border-radius:13px;width:46px;height:46px;background:#2458dc;color:white}
  .dcm .dc-state{display:inline-flex;align-items:center;gap:7px;font-size:13px}
  .dcm .dc-state:before{content:'';background:currentColor;width:7px;height:7px;border-radius:50%}
  .dcm .dc-ready{color:var(--ok)}
  .dcm .dc-sub,.dcm time,.dcm code{color:var(--muted);font-size:13px}
  .dcm code{user-select:text;overflow-wrap:anywhere}
  .dcm .dc-block{border-block:1px solid var(--line);padding:21px 0 23px;display:grid;gap:14px}
  .dcm .dc-actions{gap:8px}
  .dcm button{cursor:pointer;color:inherit;background:none;border:1px solid var(--line);padding:8px 14px;font:inherit;line-height:1.4;border-radius:9px}
  .dcm button:hover{background:var(--tint)}
  .dcm button.dc-primary{background:#2458dc;border-color:transparent;color:white}
  .dcm button.dc-primary:hover{background:#1949bf}
  .dcm button:disabled{opacity:.6;cursor:wait}
  .dcm .dc-note{margin-top:10px;font-size:13px;white-space:pre-wrap;user-select:text;overflow-wrap:anywhere}
  .dcm .dc-hist{margin:36px 0 14px}
  .dcm .dc-item{width:100%;justify-content:space-between;border:none;padding:12px 8px;flex-wrap:nowrap;text-align:left}
  .dcm .dc-item span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
  .dcm time{white-space:nowrap;font-variant-numeric:tabular-nums}
  .dcm .dc-empty{margin-top:18px;font-size:14px;color:var(--muted)}
  @media(prefers-color-scheme:dark){.dcm{--ok:#55cfa0}}
  `
  function Icon({size=20}) {
    return h('svg',{width:size,height:size,viewBox:'0 0 32 32',fill:'none',stroke:'currentColor',strokeWidth:2.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},
      h('path',{d:'m11 7-9 9 9 9m10-18 9 9-9 9M13 26l6-20'}))
  }
  function apply(ctx) {
    const call=async op=>{
      const result=await ctx.connection.rpc.call('/api','codex-mcp/control',{op},AbortSignal.timeout(8000))
      if(!result?.ok||!result.value)throw Error('未连接到 DSH')
      return result.value
    }
    function Panel() {
      const [data,set]=useState(null),[busy,lock]=useState(false),[note,notify]=useState(''),[confirm,ask]=useState(false)
      useEffect(()=>{
        if(busy)return
        let live=true
        const poll=()=>call('status').then(v=>{if(live)set(v)},()=>{if(live)set({error:'未连接到 DSH'})})
        poll()
        const timer=setInterval(poll,4500)
        return ()=>{live=false;clearInterval(timer)}
      },[busy])
      async function act(op) {
        if(op==='copy'){
          try{await navigator.clipboard.writeText(data.handoff);notify('已复制，粘贴到本机 Codex 即可。')}
          catch{notify(data.handoff)}
          return
        }
        ask(false);lock(true);notify('')
        try {
          const next=await call(op)
          if(next.error)return notify(next.error)
          set(next)
          notify(op==='register'?'已注册。重新打开 Codex 并新建对话。':'已移除注册，旧连接密钥已失效。')
        }catch{notify('操作未完成，请重试')}
        finally{lock(false)}
      }
      const button=(label,onClick,primary=false)=>h('button',{type:'button',className:primary?'dc-primary':'',onClick,disabled:busy},label)
      const div=(className,...children)=>h('div',{className},...children)
      const date=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
      const registered=data?.registration==='registered'
      return h('div',{className:'dcm'},h('style',null,css),h('main',null,
        div('dc-head',div('dc-icon',h(Icon,{size:27})),h('h1',null,'Codex MCP')),
        !data||data.error?div('dc-block',data?.error||'正在连接…'):
        h('section',{className:'dc-block'},
          div('dc-bar',h('h2',null,'本机服务'),div('dc-state dc-ready','运行中')),
          div('dc-bar',h('code',null,data.url),div('dc-sub',data.lastSeen?'上次通信 '+date(data.lastSeen):'等待首次通信')),
          div('dc-bar',h('h2',null,'Codex'),div('dc-sub',registered?'已注册':data.registration==='conflict'?'存在同名配置':'未注册')),
          confirm?div('dc-actions','移除注册并更换密钥？',button('确认断开',()=>act('revoke')),button('取消',()=>ask(false))):
          div('dc-actions',!registered&&button('注册到 Codex',()=>act('register'),true),button('复制接入指令',()=>act('copy')),registered&&button('断开连接',()=>ask(true)))),
        note&&h('p',{role:'status',className:'dc-note'},note),
        data?.sessions&&h('section',null,div('dc-bar dc-hist',h('h2',null,'最近会话'),div('dc-sub','仅显示 Codex 发起的讨论')),
          data.sessions.length?data.sessions.map(row=>h('button',{type:'button',key:row.sessionId,className:'dc-item',onClick:()=>ctx.uiWorkspace.openSession(row.sessionId)},
            h('span',null,row.title),h('time',null,row.running?'回复中':date(row.updated)),'›')):
            h('p',{className:'dc-empty'},'在 Codex 中试试「请和 DSH 讨论这个方案」。'))))
    }
    ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'dsh-codex-mcp'},Panel))
    ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'dsh-codex-mcp',label:()=> 'Codex MCP',order:-8},Icon))
  }
  return {inject:['slots','connection','uiWorkspace'],apply}
}})
