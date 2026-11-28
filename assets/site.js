// Flexure: tiny enhancements only. No analytics, no trackers, no network calls.
(function(){
  var y=document.getElementById('yr'); if(y) y.textContent=new Date().getFullYear();
  var v=document.getElementById('mark-loop');
  if(v && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    v.removeAttribute('autoplay'); v.pause();
  }
})();
