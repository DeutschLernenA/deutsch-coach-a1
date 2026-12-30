(() => {
'use strict';
const $=id=>document.getElementById(id);
const passages=[
{id:'r1',title:'Ein normaler Arbeitstag',text:'Ich heiße Lara und wohne in München. Von Montag bis Freitag arbeite ich in einem Büro. Ich fahre mit dem Bus zur Arbeit. Um acht Uhr beginnt mein Arbeitstag. In der Mittagspause esse ich mit meinen Kollegen. Um fünf Uhr fahre ich nach Hause.',vi:'Tôi tên Lara và sống ở Munich. Từ thứ Hai đến thứ Sáu tôi làm việc trong văn phòng. Tôi đi xe buýt đến chỗ làm. Ngày làm việc bắt đầu lúc tám giờ. Trong giờ nghỉ trưa tôi ăn cùng đồng nghiệp. Lúc năm giờ tôi về nhà.',q:[['Wo wohnt Lara?',['Berlin','München','Hamburg'],1],['Wie fährt sie zur Arbeit?',['Mit dem Bus','Mit dem Zug','Zu Fuß'],0],['Wann beginnt ihr Arbeitstag?',['Um sieben Uhr','Um acht Uhr','Um neun Uhr'],1]]},
{id:'r2',title:'Ein Wochenende in Köln',text:'Am Samstag besucht Tom seine Freundin Mia in Köln. Sie treffen sich um zehn Uhr am Bahnhof. Zuerst trinken sie Kaffee. Danach gehen sie in die Altstadt und machen Fotos. Am Nachmittag essen sie Pizza. Am Sonntag fährt Tom mit dem Zug nach Bonn zurück.',vi:'Thứ Bảy Tom đến thăm bạn Mia ở Cologne. Họ gặp nhau lúc mười giờ tại nhà ga. Đầu tiên họ uống cà phê. Sau đó họ đi vào phố cổ và chụp ảnh. Buổi chiều họ ăn pizza. Chủ nhật Tom đi tàu về Bonn.',q:[['Wen besucht Tom?',['Mia','Seinen Bruder','Seine Mutter'],0],['Wo treffen sie sich?',['Im Café','Am Bahnhof','Im Park'],1],['Wann fährt Tom zurück?',['Am Samstag','Am Sonntag','Am Montag'],1]]},
{id:'r3',title:'Eine neue Wohnung',text:'Nina sucht eine neue Wohnung. Sie arbeitet in Frankfurt und möchte in der Nähe vom Bahnhof wohnen. Die Wohnung hat zwei Zimmer, eine Küche und ein kleines Bad. Die Miete kostet 650 Euro im Monat. Am Freitag besichtigt Nina die Wohnung.',vi:'Nina đang tìm căn hộ mới. Cô làm việc ở Frankfurt và muốn sống gần nhà ga. Căn hộ có hai phòng, một bếp và phòng tắm nhỏ. Tiền thuê là 650 euro mỗi tháng. Thứ Sáu Nina đi xem căn hộ.',q:[['Wo arbeitet Nina?',['In Köln','In Frankfurt','In Bonn'],1],['Wie viele Zimmer hat die Wohnung?',['Ein','Zwei','Drei'],1],['Wie viel kostet die Miete?',['560 Euro','600 Euro','650 Euro'],2]]}
];
const prompts=[
['Stell dich kurz vor','Giới thiệu tên, nơi sống, công việc/học tập và một sở thích.','Ich heiße ... Ich wohne in ...'],
['Mein Tagesablauf','Mô tả giờ thức dậy, học/làm, bữa ăn và buổi tối.','Ich stehe um ... Uhr auf. Danach ...'],
['Meine Stadt','Giới thiệu thành phố, phương tiện đi lại và một địa điểm yêu thích.','Ich wohne in ... In meiner Stadt ...']
];
let timer=null;
const get=()=>window.DeutschCoach&&window.DeutschCoach.getState();
const persist=()=>window.DeutschCoach&&window.DeutschCoach.saveState();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count=s=>(String(s).trim().match(/\S+/g)||[]).length;
function ensure(){const s=get();if(!s)return null;s.phase2=s.phase2&&typeof s.phase2==='object'?s.phase2:{reading:null,writing:[]};if(!Array.isArray(s.phase2.writing))s.phase2.writing=[];return s;}
function coach(){return window.DeutschCoach||null;}
function remain(x){return Math.max(0,x.duration-(Date.now()-x.started));}
function renderReading(){
 const s=ensure(),host=$('p2Reading');if(!s||!host)return;
 const x=s.phase2.reading;
 if(!x||x.done){
  host.innerHTML=(x&&x.done?'<p class="notice">Kết quả gần nhất: '+x.score+'/'+x.total+' câu đúng.</p>':'')+'<label>Thời lượng <select id="p2Duration" class="input"><option value="5">5 phút</option><option value="8" selected>8 phút</option><option value="10">10 phút</option><option value="25">25 phút</option></select></label>'+passages.map(p=>'<div class="wordcard"><b>'+esc(p.title)+'</b><p class="small muted">'+p.q.length+' câu hỏi · A1</p><button class="btn primary" data-p2-start="'+p.id+'">Bắt đầu</button></div>').join('');
  host.querySelectorAll('[data-p2-start]').forEach(b=>b.onclick=()=>{const p=passages.find(v=>v.id===b.dataset.p2Start);s.phase2.reading={id:p.id,started:Date.now(),duration:Number($('p2Duration').value)*60000,answers:{},done:false};persist();renderReading();});
  return;
 }
 const p=passages.find(v=>v.id===x.id)||passages[0];
 host.innerHTML='<div class="row"><b>'+esc(p.title)+'</b><span class="p2-timer" id="p2Timer"></span></div><p class="reading-text">'+esc(p.text)+'</p><details><summary>Bản dịch tiếng Việt</summary><p>'+esc(p.vi)+'</p></details>'+p.q.map((q,i)=>'<div class="p2-question"><b>'+(i+1)+'. '+esc(q[0])+'</b>'+q[1].map((v,j)=>'<label><input type="radio" name="p2q'+i+'" value="'+j+'" '+(x.answers[i]===j?'checked':'')+'> '+esc(v)+'</label>').join('')+'</div>').join('')+'<p class="small muted">Hết giờ không khóa bài. Bạn vẫn có thể nộp bài.</p><button class="btn primary" id="p2Submit">Nộp bài đọc</button>';
 host.querySelectorAll('input[type=radio]').forEach(el=>el.onchange=()=>{x.answers[Number(el.name.slice(3))]=Number(el.value);persist();});
  $('p2Submit').onclick=()=>{
   if(x.done)return;
   x.score=p.q.reduce((n,q,i)=>n+(x.answers[i]===q[2]?1:0),0);x.total=p.q.length;x.done=true;x.finished=Date.now();
   const c=coach();
   p.q.forEach((q,i)=>{
    if(x.answers[i]===undefined)return;
    if(x.answers[i]===q[2])c?.recordSkillResult?.('lesen',true);
    else c?.addMistake?.('p2-'+p.id+'-'+i,q[0],q[1][q[2]],'Đáp án đúng được tìm trực tiếp trong đoạn đọc. Hãy xác định câu chứa thông tin và phân biệt chi tiết gây nhiễu.','question','lesen');
   });
   persist();renderReading();renderDiagnosis();
  };
 if(timer)clearInterval(timer);
 const tick=()=>{const el=$('p2Timer');if(!el)return;const ms=remain(x);el.textContent=ms===0?'Hết giờ':String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms%60000/1000)).padStart(2,'0');};
 tick();timer=setInterval(tick,1000);
}
function renderWriting(){
 const s=ensure(),host=$('p2Writing');if(!s||!host)return;
 const old=s.phase2.writing[0]||{},idx=Number.isInteger(old.promptIndex)?old.promptIndex:0,p=prompts[idx];
 const rubric=[['task','Đáp ứng đủ các ý trong đề bài'],['order','Động từ và trật tự từ đúng'],['nouns','Danh từ viết hoa; mạo từ phù hợp'],['vocab','Từ vựng phù hợp, ít lặp từ'],['clarity','Chính tả, dấu câu và câu dễ hiểu']];
 host.innerHTML='<label>Chủ đề <select id="p2Prompt" class="input">'+prompts.map((v,i)=>'<option value="'+i+'" '+(i===idx?'selected':'')+'>'+v[0]+'</option>').join('')+'</select></label><p id="p2Task">'+p[1]+'</p><p class="small muted">Gợi ý: '+p[2]+'</p><textarea id="p2Draft" class="input" rows="5" placeholder="Viết khoảng 30 từ bằng tiếng Đức...">'+esc(old.text||'')+'</textarea><p><b id="p2Count">'+count(old.text||'')+'</b> từ · mục tiêu khoảng 30 từ</p><div class="p2-meter"><i id="p2Meter" style="width:'+Math.min(100,count(old.text||'')/30*100)+'%"></i></div><h4>Rubric tự chấm · mỗi tiêu chí 0 hoặc 2 điểm</h4><div class="p2-rubric">'+rubric.map(([id,label])=>'<label><input type="checkbox" data-rubric="'+id+'" '+((old.rubric||[]).includes(id)?'checked':'')+'> '+label+'</label>').join('')+'</div><button class="btn primary" id="p2Save">Lưu bài và tự chấm</button><button class="btn" id="p2CopyContext">Sao chép ngữ cảnh hỏi AI</button><p id="p2Result" class="notice small">'+(old.savedAt?'Lần lưu trước: '+old.wordCount+' từ · '+(old.rubric||[]).length*2+'/10 điểm.':'Tự đánh dấu các tiêu chí bạn đã đáp ứng.')+'</p>';
 $('p2Prompt').onchange=()=>{$('p2Task').textContent=prompts[Number($('p2Prompt').value)][1];};
 $('p2Draft').oninput=()=>{$('p2Count').textContent=count($('p2Draft').value);$('p2Meter').style.width=Math.min(100,count($('p2Draft').value)/30*100)+'%';const s=ensure();const draft={...(s.phase2.writing[0]||{}),promptIndex:Number($('p2Prompt').value),text:$('p2Draft').value,wordCount:count($('p2Draft').value),updatedAt:Date.now()};s.phase2.writing[0]=draft;persist();};
 $('p2Save').onclick=()=>{const text=$('p2Draft').value.trim(),rubricIds=[...host.querySelectorAll('[data-rubric]:checked')].map(el=>el.dataset.rubric);s.phase2.writing[0]={promptIndex:Number($('p2Prompt').value),text,wordCount:count(text),rubric:rubricIds,savedAt:Date.now(),topicTag:'writing:short-a1'};persist();$('p2Result').textContent='Đã lưu: '+count(text)+' từ · '+rubricIds.length*2+'/10 điểm tự chấm. Đây không phải điểm do hệ thống tự đánh giá.';};$('p2CopyContext').onclick=async()=>{const text='1. TopicTag: writing:short-a1\\n2. Đề bài: '+prompts[Number($('p2Prompt').value)][1]+'\\n3. Bản nháp: '+$('p2Draft').value+'\\n4. Rubric tự chấm: '+[...host.querySelectorAll('[data-rubric]:checked')].map(x=>x.dataset.rubric).join(', ')+'\\n5. Hãy phản hồi đúng 5 dòng bằng tiếng Việt: lỗi chính, quy tắc, cách sửa, câu mẫu A1, bài tập tương tự.';try{await navigator.clipboard.writeText(text);$('p2Result').textContent='Đã sao chép ngữ cảnh 5 dòng.';}catch{$('p2Result').textContent=text;}};
}
function renderDiagnosis(){
 const host=$('p2Diagnosis'),c=coach();if(!host)return;
 const groups=c?.getWeaknesses?.()||[];
 const stats=c?.getState?.()?.skillStats||{};
 const attempts=Object.values(stats).reduce((n,x)=>n+(Number(x?.attempts)||0),0);
 if(!groups.length){host.innerHTML='<div class="notice">Chưa đủ dữ liệu để kết luận. Hệ thống chỉ hiển thị điểm yếu khi một kỹ năng có ít nhất 5 lượt trả lời và tối thiểu 2 lần sai. Hiện có '+attempts+' lượt được ghi nhận.</div>';return;}
 host.innerHTML='<p class="small muted">Ba nhóm có tỷ lệ sai cao nhất trong các kỹ năng đủ dữ liệu (tối thiểu 5 lượt và 2 lần sai). Bản ghi ôn tập không bị đếm trùng với lỗi gốc.</p>'+
 groups.map((g,i)=>'<div class="wordcard"><div class="row"><b>'+(i+1)+'. '+esc(g.label)+'</b><b>'+Math.round(g.rate*100)+'% sai</b></div><div class="p2-meter"><i style="width:'+Math.round(g.rate*100)+'%"></i></div><p class="small muted">'+g.incorrect+' lỗi / '+g.attempts+' lượt trả lời</p><button class="btn primary" data-weakness-tag="'+esc(g.tag)+'">Ôn riêng cụm này</button></div>').join('')+
 '<button class="btn" id="p2ClearWeakness">Bỏ lọc ôn tập</button>';
 host.querySelectorAll('[data-weakness-tag]').forEach(b=>b.onclick=()=>{if(window.setReviewTopicFilter)window.setReviewTopicFilter(b.dataset.weaknessTag);});
 $('p2ClearWeakness').onclick=()=>{if(window.setReviewTopicFilter)window.setReviewTopicFilter(null);};
}
window.stopPhase2Timer=()=>{if(timer){clearInterval(timer);timer=null;}};
window.renderPhase2=()=>{window.stopPhase2Timer();renderReading();renderWriting();renderDiagnosis();};

document.addEventListener('keydown',event=>{
 if(!['1','2','3'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey)return;
 const target=event.target;if(target&&(['INPUT','TEXTAREA','SELECT'].includes(target.tagName)||target.isContentEditable))return;
 const page=document.getElementById('practicePage');if(!page||page.classList.contains('hide'))return;
 const host=document.getElementById('p2Reading');if(!host)return;
 const groups=[...host.querySelectorAll('.p2-question')];
 const first=groups.find(group=>!group.querySelector('input:checked'));if(!first)return;
 const option=first.querySelectorAll('input[type="radio"]')[Number(event.key)-1];if(option){event.preventDefault();option.click();}
});
})();