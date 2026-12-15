(function(){
  var views=["home","offline","online","apply-offline","apply-online"];
  var $=function(q,r){return (r||document).querySelector(q);};
  var $$=function(q,r){return [].slice.call((r||document).querySelectorAll(q));};
  var pend=null;

  /* 화면 바꾸기 */
  function route(){
    var h=(location.hash||"#home").slice(1);
    var anchor=(h==="why"||h==="coach"||h==="amb");
    var v=views.indexOf(h)>=0?h:"home";
    var hasBar=false;
    views.forEach(function(n){
      document.getElementById("v-"+n).hidden = n!==v;
      var b=document.getElementById("bar-"+n);
      if(b){ b.hidden = n!==v; if(n===v) hasBar=true; }
    });
    $(".bar").hidden=!hasBar;
    document.body.style.paddingBottom=hasBar?"":"0";
    var a=$("#navcta");
    if(v==="online"||v==="apply-online"){a.href="#apply-online";a.textContent="온라인 코칭 신청";}
    else{a.href="#apply-offline";a.textContent="정규 강습 신청";}
    a.hidden=(v==="apply-offline"||v==="apply-online");
    if(anchor){var el=document.getElementById(h); if(el) el.scrollIntoView();}
    else window.scrollTo(0,0);
    if(v==="apply-offline"||v==="apply-online"){
      var f=$("#v-"+v+" form.ap");
      if(f.hidden){f.reset(); f.hidden=false; f.nextElementSibling.hidden=true; $("#kid").hidden=true; if(v==="apply-offline") fillClass();}
      prefill(v);
    }
    if(v==="offline") equalize();
  }

  /* 종목 막대 */
  $$(".tabs[role=tablist]").forEach(function(g){
    var bs=$$("button",g);
    bs.forEach(function(b){b.addEventListener("click",function(){
      bs.forEach(function(x){
        var on=x===b; x.setAttribute("aria-selected",on?"true":"false");
        document.getElementById(x.dataset.tab).hidden=!on;
      });
      if(g.id==="tabs-off") offTab(b.dataset.tab);
    });});
  });
  function offTab(id){
    var bal=id==="off-bal";
    $("#lad").hidden=bal; $("#lad-bal").hidden=!bal; $("#one").hidden=bal;
    $("#one-disc").textContent=id==="off-race"?"레이싱":"프리스타일";
    equalize();
  }

  /* 가격 사다리: 누르면 그 반으로 내려갑니다 */
  $$(".ladder button").forEach(function(b){b.addEventListener("click",function(){
    var i=+b.dataset.i, t;
    if(i===3) t=$("#one");
    else{
      var on=$("#tabs-off button[aria-selected=true]");
      t=$$("#"+on.dataset.tab+" .c")[i];
    }
    if(t) t.scrollIntoView({block:"start"});
  });});

  /* 컴퓨터에서 반 카드 세 장의 키를 맞춥니다. 펼친 카드만 길어집니다 */
  function equalize(){
    ["off-free","off-race"].forEach(function(id){
      var cs=$$("#"+id+" .c");
      cs.forEach(function(c){c.style.minHeight="";});
      if(!window.matchMedia||!matchMedia("(min-width:900px)").matches) return;
      if(cs.some(function(c){return $("details",c).open;})) return;
      var h=0; cs.forEach(function(c){h=Math.max(h,c.offsetHeight);});
      if(h) cs.forEach(function(c){c.style.minHeight=h+"px";});
    });
  }
  window.addEventListener("resize",equalize);
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(equalize);

  /* 정규 강습 신청서: 종목에 맞는 반만 보여 줍니다 */
  var d=$("#o-disc"), c=$("#o-class"), sum=$("#sum-off");
  var lv=["잘 모르겠습니다 (레벨 테스트 후 결정)","입문·초급반 · {{정규_기간}} {{정규_입문_가격}}만 원","중급반 · {{정규_기간}} {{정규_중급_가격}}만 원","엘리트반 · {{정규_기간}} {{정규_엘리트_가격}}만 원","루펠 원 · {{정규_기간}} {{루펠원_가격}}만 원"];
  var map={"BMX 프리스타일":lv,"BMX 레이싱":lv,"밸런스바이크":["밸런스바이크반 1 ~ 3세","밸런스바이크반 4 ~ 7세"]};
  var time={"입문·초급반":"주 1회 {{정규_입문_수업}}","중급반":"주 1회 {{정규_중급_수업}}","엘리트반":"주말 주 1회 {{정규_엘리트_수업}}","루펠 원":"주 1회 {{루펠원_수업}}"};
  function fillClass(){
    var list=map[d.value]||[];
    c.innerHTML="";
    var o=document.createElement("option");o.value="";o.textContent=list.length?"골라 주십시오":"종목을 먼저 골라 주십시오";c.appendChild(o);
    list.forEach(function(t){var e=document.createElement("option");e.textContent=t;c.appendChild(e);});
    c.disabled=!list.length;
    summary();
  }
  function summary(){
    var v=c.value, t="";
    if(d.value&&v&&v.indexOf("잘 모르겠습니다")<0){
      t=(d.value==="밸런스바이크"?"":d.value+" · ")+v;
      var k=v.split(" · ")[0]; if(time[k]) t+=" · "+time[k];
    }
    sum.textContent=t; sum.hidden=!t;
  }
  d.addEventListener("change",fillClass);
  c.addEventListener("change",summary);

  /* 보고 있던 종목과 누른 반·상품이 신청서에 미리 골라져 있게 합니다 */
  var M={"off-free":"BMX 프리스타일","off-race":"BMX 레이싱","off-bal":"밸런스바이크","on-mtb":"MTB","on-free":"BMX 프리스타일","on-race":"BMX 레이싱"};
  document.addEventListener("click",function(e){
    var a=e.target.closest&&e.target.closest("a.pick");
    if(a) pend={c:a.getAttribute("data-c"),p:a.getAttribute("data-p")};
  });
  function prefill(v){
    var off=v==="apply-offline";
    var t=$((off?"#tabs-off":"#tabs-on")+" button[aria-selected=true]");
    var sel=off?d:$("#n-bike");
    var val=t&&M[t.dataset.tab];
    if(val&&sel.value!==val){sel.value=val; if(off) fillClass();}
    if(pend){
      if(pend.c){c.value=pend.c; summary();}
      if(pend.p){var r=$('input[name=product][value="'+pend.p+'"]'); if(r){r.checked=true; $("#p-err").hidden=true;}}
      pend=null;
    }
  }

  /* 온라인 신청서: 자녀를 고르면 아이 칸이 열립니다 */
  $$("input[name=target]").forEach(function(r){
    r.addEventListener("change",function(){
      var kid=$("input[name=target]:checked").value==="자녀";
      $("#kid").hidden=!kid; $("#n-cname").required=kid; $("#n-cage").required=kid;
    });
  });
  $$("input[name=product]").forEach(function(r){r.addEventListener("change",function(){$("#p-err").hidden=true;});});

  /* 신청서 보내기 (시안: 실제로 보내지 않습니다) */
  $$("form.ap").forEach(function(f){
    f.addEventListener("submit",function(e){
      e.preventDefault();
      if(f.id==="f-on"&&!$("input[name=product]:checked")){
        $("#p-err").hidden=false; $("#p-err").scrollIntoView({block:"center"}); return;
      }
      if(!f.checkValidity()){ f.reportValidity(); return; }
      f.hidden=true; f.nextElementSibling.hidden=false; sum.hidden=true; window.scrollTo(0,0);
    });
  });

  $(".nav .lg").addEventListener("click",function(e){
    e.preventDefault();
    if(location.hash!=="#home") location.hash="#home"; else route();
    window.scrollTo(0,0);
  });
  window.addEventListener("hashchange",route); route();

  /* 사이드 메뉴 */
  var mb=$("#mbtn"), side=$("#side"), sbg=$("#sidebg");
  function sOpen(){side.hidden=false;sbg.hidden=false;mb.setAttribute("aria-expanded","true");document.body.style.overflow="hidden";$("#sclose").focus();}
  function sClose(){side.hidden=true;sbg.hidden=true;mb.setAttribute("aria-expanded","false");document.body.style.overflow="";}
  mb.addEventListener("click",sOpen); sbg.addEventListener("click",sClose); $("#sclose").addEventListener("click",sClose);
  side.addEventListener("click",function(e){
    var a=e.target.closest("a"); if(!a) return;
    sClose();
    if(a.getAttribute("href")===location.hash){ e.preventDefault(); route(); }   /* 지금 보는 곳을 다시 눌러도 그 자리로 갑니다 */
  });
  document.addEventListener("keydown",function(e){ if(e.key==="Escape"&&!side.hidden){ sClose(); mb.focus(); } });
})();

/* 현재 인원: 기존 신청 시트의 확인된 인원을 불러옵니다(실패하면 적어 둔 숫자 그대로). */
(function(){try{fetch("{{설정_현재인원_주소}}").then(function(r){return r.json()}).then(function(d){if(!d||!d.counts)return;document.querySelectorAll("[data-now]").forEach(function(e){var n=d.counts[e.getAttribute("data-now")];if(typeof n==="number"&&n>=0&&n<100&&Math.floor(n)===n)e.textContent=n+"명"})}).catch(function(){})}catch(e){}})();
