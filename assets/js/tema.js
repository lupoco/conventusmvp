/* Şifresiz (http) açılırsa https ile yeniden açar; ilk boyamadan önce kayıtlı temayı uygular. */
(function(){try{var l=location;if(l.protocol==="http:"&&l.hostname!=="localhost"&&l.hostname!=="127.0.0.1")l.replace("https://"+l.host+l.pathname+l.search+l.hash);}catch(e){}})();
(function(){try{var t=localStorage.getItem("cv-theme");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t);}catch(e){}})();
