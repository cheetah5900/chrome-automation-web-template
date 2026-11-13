async function getErrorFromResponse(res) {
  let errMsg = `Server error: ${res.status}`;
  try {
    const errData = await res.json();
    if (errData && errData.detail) {
      return errData.detail;
    }
  } catch (jsonErr) {
    try {
      const txt = await res.text();
      if (txt && txt.length < 500) {
        errMsg = txt;
      } else if (txt) {
        const match = txt.match(/<title>([\s\S]*?)<\/title>/i) || txt.match(/<h1>([\s\S]*?)<\/h1>/i);
        if (match && match[1]) {
          errMsg = match[1].trim();
        }
      }
    } catch (txtErr) {}
  }
  return errMsg;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let icon = '🔔';
  if (type === 'success') icon = '✅';
  else if (type === 'error') icon = '❌';
  else if (type === 'info') icon = 'ℹ️';

  toast.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-content">${message}</span>
    <button class="toast-close" title="Close">&times;</button>
  `;

  // Close on click close button
  toast.querySelector('.toast-close').addEventListener('click', () => {
    toast.classList.remove('show');
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 400);
  });

  container.appendChild(toast);

  // Trigger animation after adding to DOM
  setTimeout(() => {
    toast.classList.add('show');
  }, 10);

  // Auto remove after 4 seconds
  setTimeout(() => {
    if (toast.parentNode) {
      toast.classList.remove('show');
      toast.classList.add('hide');
      setTimeout(() => toast.remove(), 400);
    }
  }, 4000);
}

// Override window.alert to automatically use our beautiful top-right toast system
window.alert = function (message) {
  let type = 'info';
  const msgLower = message.toLowerCase();
  if (msgLower.includes('success') || msgLower.includes('saved') || msgLower.includes('set to') || msgLower.includes('completed')) {
    type = 'success';
  } else if (msgLower.includes('error') || msgLower.includes('fail') || msgLower.includes('please') || msgLower.includes('first')) {
    type = 'error';
  }
  showToast(message, type);
};

async function jsonFetch(url, options = {}) {
  const headers = options.headers || {};
  if (options.body && typeof options.body === 'string' && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }
  options.headers = headers;
  const res = await fetch(url, options);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
    throw e;
  }
  if (!res.ok) throw new Error(data.detail || data.message || 'Request failed');
  return data;
}

let profileCache = [];

function updateTooltips() {
  const firstTimeWaiting = document.getElementById('firstTimeWaitingInput')?.value || '60';
  const checkInterval = document.getElementById('checkIntervalInput')?.value || '60';
  const maxChecks = document.getElementById('maxChecksInput')?.value || '3';
  const waitSeconds = document.getElementById('cfg_video_wait_seconds')?.value || '60';
  
  const select = document.getElementById('profileSelect');
  const selected = (profileCache || []).find(x => x.name === select?.value);
  const port = selected ? Number(selected.debug_port || 9222) : 9222;
  const profileName = selected ? selected.name : '';
  const startupUrls = selected ? (selected.startup_urls || []) : [];
  const startupUrlsText = startupUrls.length > 0 ? startupUrls.join(', ') : 'ไม่มี';

  const tooltipImportLakornAuto = document.getElementById('tooltip_btnImportLakornAuto');
  if (tooltipImportLakornAuto) {
    tooltipImportLakornAuto.textContent = `📥 ขั้นตอนการนำเข้าข้อมูลละครอัตโนมัติ (ภาพ/บท):
1. ดึงข้อมูลละครจากระบบตามชื่อเรื่องและ EP ที่ระบุ
2. จัดระบบจัดเก็บรูปภาพ Reference ลงเครื่องตามโครงสร้างที่ถูกต้อง
3. แปลงไฟล์บทละครแยกตาม Round (1-10) บันทึกเข้าไฟล์ Config`;
  }

  const tooltipImportVideoLakornAuto = document.getElementById('tooltip_btnImportVideoLakornAuto');
  if (tooltipImportVideoLakornAuto) {
    tooltipImportVideoLakornAuto.textContent = `📥 ขั้นตอนการนำเข้าข้อมูลละครอัตโนมัติ (วิดีโอ):
1. ดึงข้อมูลละครและคิววิดีโอตามชื่อเรื่อง ตอน และ EP
2. จัดโครงสร้างบทพรอพต์วิดีโอของแต่ละรอบ (1-10) ลงสู่ไฟล์ Config`;
  }

  const tooltipGemini = document.getElementById('tooltip_btn_step3_gemini');
  if (tooltipGemini) {
    tooltipGemini.textContent = `▶️ ขั้นตอนการรันผ่าน Google Gemini:
1. ดึงเบราว์เซอร์ -> สลับไปยังแท็บ gemini.google.com (ถ้าไม่พบ จะเปิดแท็บใหม่และหน่วง 3.0 วินาที)
2. โฟกัสช่องกรอกคำสั่ง
3. อัปโหลด Reference Image (สูงสุด 7 รูป) ทีละรูป: คลิกอัปโหลด -> รอ 1.2 วินาที -> คลิกตัวเลือกภาพ -> ใช้ AppleScript ป้อนเส้นทางรูปภาพใน File Dialog -> รอ 2.5 วินาทีต่อรูป
4. ดีเลย์ 0.5 วินาที -> คัดลอกพรอพต์และสั่งวาง (Cmd+V) -> ดีเลย์ 0.3 วินาที
5. คลิกปุ่ม Send (สูงสุด 3 ครั้ง) -> ดีเลย์ 1.0 วินาทีต่อครั้ง
6. ตรวจจับการเริ่มประมวลผล (ภายใน 5 วินาที)
7. รอจนเจเนอเรตเสร็จ: ดีเลย์เริ่มแรก ${firstTimeWaiting} วินาที จากนั้นตรวจสอบปุ่ม Stop ทุกๆ ${checkInterval} วินาที (ตรวจสูงสุด ${maxChecks} ครั้ง)`;
  }

  const tooltipChatGPT = document.getElementById('tooltip_btn_step3_chatgpt');
  if (tooltipChatGPT) {
    const chatgptModeSelect = document.getElementById('chatgptChatModeSelect');
    const chatgptModeVal = chatgptModeSelect ? chatgptModeSelect.value : 'new';
    const chatgptUrlInput = document.getElementById('chatgptUrlInput');
    const chatgptUrlVal = chatgptUrlInput ? chatgptUrlInput.value.trim() : '';

    let modeDescription = '';
    if (chatgptModeVal === 'new') {
      modeDescription = `1. เปิดหน้าเว็บโปรเจกต์ ChatGPT ตาม URL ที่กำหนด: "${chatgptUrlVal || 'ไม่ได้กำหนด'}" เพื่อเตรียมสร้างแชทใหม่
2. รอจนกว่ากล่องข้อความและหน้าเว็บจะโหลดเสร็จสมบูรณ์
3. ปิดแท็บ ChatGPT เก่าอื่นๆ ที่เปิดค้างไว้เพื่อความเป็นระเบียบ`;
    } else {
      modeDescription = `1. สลับไปยังแท็บ ChatGPT ที่กำลังเปิดค้างไว้ล่าสุด (ถ้าไม่พบ จะเปิดแท็บใหม่ chatgpt.com และดีเลย์หน้าเว็บโหลด 3.0 วินาที)`;
    }

    tooltipChatGPT.textContent = `▶️ ขั้นตอนการรันผ่าน ChatGPT:
${modeDescription}
2. นำเบราว์เซอร์ไปที่ฉากหน้า (Physical Switch) และสลับแท็บไปยัง chatgpt.com
3. ตรวจสอบสถานะการทำงาน:
   - หากรันต่อเนื่อง สุ่มดีเลย์เลียนแบบพฤติกรรมมนุษย์ (1-5 วินาที)
   - หากมีงานเจเนอเรตเดิมค้างอยู่: หน่วงเวลารอ ${firstTimeWaiting} วินาที จากนั้นตรวจสอบสถานะปุ่ม Stop ทุกๆ ${checkInterval} วินาที (สูงสุด ${maxChecks} ครั้ง)
4. อัปโหลดรูปภาพตัวละคร (สูงสุด 7 รูป) ทีละรูป:
   - คลิกปุ่มบวก (+) หรือกดคีย์ลัด Cmd+U -> รอ 1.5 วินาที
   - ใช้ AppleScript พิมพ์ระบุเส้นทางไฟล์รูปภาพใน File Dialog -> รอ 2.5 วินาทีต่อภาพ
5. ดีเลย์ 0.5 วินาที -> วางข้อความพรอพต์แบบทีละอักขระเพื่อความปลอดภัย
6. คลิกปุ่ม Send หรือกด Enter สำรองเพื่อส่งข้อมูล -> หน่วงเวลารอเริ่มกระบวนการ 3.0 วินาที`;
  }

  const tooltipChatGPTDownload = document.getElementById('tooltip_btn_chatgpt_download');
  if (tooltipChatGPTDownload) {
    tooltipChatGPTDownload.textContent = `📥 ขั้นตอนการดาวน์โหลดและจัดเก็บภาพจาก ChatGPT:
1. สลับไปยังแท็บ ChatGPT แชทที่เปิดอยู่
2. เลื่อนหน้าจอขึ้นบนสุดเพื่อโหลดภาพทั้งหมดในแชท
3. คลิกเปิดดูภาพแรกสุด (เก่าที่สุด) เพื่อเข้าหน้าขยาย (Lightbox) -> หน่วงเวลา 3.0 วินาที
4. รันลูปดาวน์โหลดทีละภาพ:
   - คลิกปุ่ม Save เพื่อดาวน์โหลดไฟล์ภาพ (.png) -> ดีเลย์ 2.5 วินาที
   - กดแป้นพิมพ์ลูกศรลง (Arrow Down) เพื่อสลับไปภาพถัดไป -> ดีเลย์ 2.5 วินาที
5. กดปุ่ม Esc เพื่อปิดหน้าขยายรูปภาพ
6. ตรวจสอบการดาวน์โหลดไฟล์จนเสร็จสมบูรณ์ (สูงสุด 30 วินาที)
7. จัดเรียงไฟล์ภาพตามเวลาการแก้ไขและเปลี่ยนชื่อเรียงลำดับเป็นตัวเลขเริ่มจากเลขที่ระบุ
8. สร้างและย้ายไฟล์ไปยังโฟลเดอร์ชื่อ "images" (หรือใส่ (n) ต่อท้ายหากโฟลเดอร์มีอยู่เดิม) ในโฟลเดอร์ Downloads`;
  }

  const tooltipStopGen = document.getElementById('tooltip_btn_stop_generation');
  if (tooltipStopGen) {
    tooltipStopGen.textContent = `🛑 ขั้นตอนการบังคับหยุดการเจเนอเรตภาพ:
1. ตั้งค่าการหยุดลูปคิวเจเนอเรตฝั่งหน้าบ้าน
2. ซ่อนแถบนับถอยหลัง Cooldown บนหน้าจอ
3. เรียก API บังคับปิดกระบวนการ (Kill) ของ Chrome บน Port ${port} ทันทีเพื่อยุติการออโตเมชันทั้งหมด`;
  }

  const tooltipRunGoogleFlow = document.getElementById('tooltip_btnRunGoogleFlow');
  if (tooltipRunGoogleFlow) {
    tooltipRunGoogleFlow.innerHTML = `▶️ <strong>ขั้นตอนการรันวิดีโอผ่าน Google Flow อย่างละเอียด:</strong><br><br>
1. <strong>สลับแท็บ Google Flow:</strong> ตรวจหาแท็บที่เปิดค้างไว้ (tools/flow, labs.google, vids.google.com) และโฟกัสแท็บนั้น<br>
2. <strong>รอหน้าโหลด / การ์ดใหม่:</strong> (รอบหลังแรก) วนเช็คการ์ดข้อความใหม่ทุกๆ 1.0 วินาที (สูงสุด 12 ครั้ง)<br>
3. <strong>โฟกัสช่องพิมพ์:</strong> เลื่อนกล่องข้อความมากลางจอและคลิกโฟกัส -> หน่วงเวลา 1.0 วินาที<br>
4. <strong>ตรวจสอบและตั้งค่าตัวเลือกวิดีโอ (Video · 6s, 9:16, x2, Veo 3.1 - Lite):</strong><br>
   - เช็คว่าตัวเลือกตรงแล้วหรือไม่ หากตรงอยู่แล้วจะข้ามการตั้งค่าทันที<br>
   - หากไม่ตรง: คลิกเปิดแผงตั้งค่า -> เลือกแท็บ Video (รอ 0.8s) -> แท็บ Frames (รอ 0.8s) -> แท็บ 9:16 (รอ 0.8s) -> แท็บ x2 (รอ 0.8s) -> เปิดดรอปดาวน์โมเดล -> เลือก Veo 3.1 - Lite (รอ 0.8s) -> แท็บ 6s (รอ 0.8s) -> กดปุ่ม Escape ปิดหน้าต่างการตั้งค่า (รอ 1.0s)<br>
5. <strong>พิมพ์เรียกใช้ Mention:</strong> พิมพ์ @ -> หน่วงเวลา 3.0 วินาที เพื่อรอเมนูขึ้น<br>
6. <strong>อ้างอิงรูปภาพ:</strong> พิมพ์เลขลำดับประจำรอบ (เช่น 01, 02) -> หน่วงเวลา 1.5 วินาที เพื่อฟิลเตอร์หาภาพ<br>
7. <strong>เลือก Autocomplete:</strong> กดปุ่ม Enter เพื่อดึง Mention Chip ของรูปภาพเข้ามา -> หน่วงเวลา 3.0 วินาที<br>
8. <strong>เคาะขึ้นบรรทัดใหม่:</strong> กดปุ่ม Shift + Enter 1 ครั้ง -> หน่วงเวลา 1.5 วินาที<br>
9. <strong>วางพรอพต์วิดีโอ:</strong> ป้อนพรอพต์ผ่าน Selenium send_keys (ขึ้นบรรทัดใหม่ด้วย Shift+Enter เคลื่อนคีย์ทุก 0.2s) -> หน่วงเวลา 1.0 วินาทีหลังป้อนเสร็จ<br>
10. <strong>บันทึกพรอพต์:</strong> กด Enter เพื่อจัดส่งพรอพต์เข้าการ์ดวิดีโอ -> หน่วงเวลา 3.0 วินาที<br>
11. <strong>เริ่มสั่งสร้างวิดีโอ:</strong> คลิกปุ่มเริ่มสร้าง (Submit) และเริ่มต้นหน่วงเวลารอคูลดาวน์ ${waitSeconds} วินาทีเพื่อเตรียมรอบถัดไป`;
  }

  const tooltipStopVideo = document.getElementById('tooltip_btnStopVideoGeneration');
  if (tooltipStopVideo) {
    tooltipStopVideo.textContent = `🛑 ขั้นตอนการบังคับหยุดการเจเนอเรตวิดีโอ:
1. ยกเลิกลูปคิวจัดส่งพรอพต์วิดีโอหน้าบ้าน
2. หยุดเวลานับถอยหลัง Cooldown บนแถบแจ้งเตือน
3. เรียก API บังคับปิดกระบวนการ (Kill) ของ Chrome บน Port ${port} ทันทีเพื่อให้สคริปต์ออโตเมชันหยุดทำงานทันที`;
  }

  const tooltipLaunchProfile = document.getElementById('tooltip_launchProfile');
  if (tooltipLaunchProfile) {
    tooltipLaunchProfile.textContent = `🚀 ขั้นตอนการเปิดเบราว์เซอร์ Chrome:
1. เรียกใช้ API หลังบ้าน /api/profiles/launch
2. ระบบจะสั่งเปิดเบราว์เซอร์ Google Chrome แบบ Remote Debugging
3. รันบนโปรไฟล์ "${profileName || 'ไม่ได้ระบุ'}" ที่ Port: ${port}
4. หน้าต่างเบราว์เซอร์จะเปิดโดยมีหน้าเว็บเริ่มต้นดังนี้: ${startupUrlsText}`;
  }

  const tooltipRunVideoHelperBtn = document.getElementById('tooltip_runVideoHelperBtn');
  if (tooltipRunVideoHelperBtn) {
    const prefixVal = document.getElementById('videoPrefixText')?.value.trim() || 'ไม่มี';
    const speedVal = document.getElementById('videoSpeedText')?.value.trim() || '1.0';
    const speedText = speedVal !== '1.0' && speedVal !== '' ? ` (เร่งความเร็ว ${speedVal} เท่า)` : '';
    
    const useBGM = document.getElementById('viewChannelUseBGM')?.checked !== false;
    const viewFolderVal = document.getElementById('viewChannelFolderText')?.value || 'ไม่ได้กำหนด';
    const durationInputs = Array.from(document.getElementById('viewDurationsContainer')?.querySelectorAll('input[id^="viewDur"]') || []);
    const durationVals = durationInputs.map(input => input.value || '-').join(', ');
    
    const container = document.getElementById('viewDurationsContainer');
    let transitionNote = 'แบบไร้รอยต่อ (Cut)';
    if (container) {
      const transSelects = Array.from(container.querySelectorAll('select[id^="viewTrans"]'));
      const hasFade = transSelects.some(sel => sel.value === 'fade');
      if (hasFade) {
        transitionNote = 'โดยมีคลิปที่ตั้งค่าเฟดรอยต่อ (Crossfade)';
      }
    }
    
    let step5 = '5. คงเสียงเดิมของวิดีโอทั้งหมดไว้';
    if (useBGM) {
      const audioPathVal = document.getElementById('viewChannelAudioPath')?.value || 'ไม่ได้กำหนด';
      step5 = `5. ผสมเสียงเดิมเข้ากับเพลงจากไฟล์: ${audioPathVal}`;
    }
    
    const isBatch = document.getElementById('videoCombineBatchMode')?.checked;
    if (isBatch) {
      const subFoldersVal = document.getElementById('videoCombineSubFoldersText')?.value || 'ไม่ได้กำหนด';
      tooltipRunVideoHelperBtn.textContent = `📥 ขั้นตอนการทำงานของ Combine (Batch Mode):
1. ระบบตรวจสอบโฟลเดอร์หลักที่ตั้งค่าไว้ (${viewFolderVal})
2. ดึงรายชื่อโฟลเดอร์ย่อยที่จะประมวลผล (${subFoldersVal})
3. สำหรับแต่ละโฟลเดอร์ย่อย:
   - นำวิดีโอแต่ละตัวภายในโฟลเดอร์ย่อยนั้นมาตัดตามความยาวที่ระบุ: [${durationVals}] วินาที${speedText}
   - นำวิดีโอที่ตัดแล้วมารวมกัน${transitionNote}
   - ${useBGM ? 'ผสมเสียงเข้ากับเพลงพื้นหลัง' : 'คงเสียงเดิมไว้'}
   - บันทึกไฟล์รวมวิดีโอผลลัพธ์เป็น '{โฟลเดอร์ย่อย}_combined.mp4' ไว้ในโฟลเดอร์ย่อยนั้น`;
    } else {
      tooltipRunVideoHelperBtn.textContent = `📥 ขั้นตอนการทำงานของ วิดีโอ + เพลง:
1. ระบบตรวจสอบโฟลเดอร์ที่ตั้งค่าไว้ (${viewFolderVal})
2. อ่านข้อมูลวิดีโอจากโฟลเดอร์นั้นตามลำดับ
3. ระบบจะตัดวิดีโอแต่ละตัวตามความยาวที่ระบุ: [${durationVals}] วินาที${speedText}
4. นำวิดีโอที่ตัดแล้วมาต่อกัน${transitionNote}
${step5}
6. บันทึกไฟล์วิดีโอรวม (Output) กลับลงในโฟลเดอร์ โดยตั้งชื่อตาม Prefix: "${prefixVal}"`;
    }
  }

  const tooltipCombineBatchSets = document.getElementById('tooltip_combineBatchSets');
  if (tooltipCombineBatchSets) {
    tooltipCombineBatchSets.innerHTML = `<strong>"Combine Batch Sets" คือเครื่องมือช่วยจัดกลุ่มโฟลเดอร์อัตโนมัติ</strong><br><br>
แทนที่จะต้องพิมพ์เองทีละแถว ระบบจะคำนวณและสร้างช่วงข้อมูล (Range) ให้คุณเองจากตัวเลข 3 ค่านี้:<br>
- <strong>Start number:</strong> โฟลเดอร์แรกที่จะเริ่มเอามาต่อกัน<br>
- <strong>Amount in a set:</strong> จำนวนโฟลเดอร์ต่อ 1 เซ็ต (เช่น 3)<br>
- <strong>Loop:</strong> จำนวนเซ็ตที่ต้องการสร้าง<br><br>
<em>ตัวอย่าง: Start=4, Amount=3, Loop=2<br>
กด "+ Add Set" จะได้ 2 แถวคือ:<br>
- Set 1: 4-6 (เอาคลิป 4,5,6 มารวมกัน)<br>
- Set 2: 7-9 (เอาคลิป 7,8,9 มารวมกัน)</em>`;
  }

  const tooltipScanMeta = document.getElementById('tooltip_btnScanMetaBatch');
  if (tooltipScanMeta) {
    const metaFolder = document.getElementById('cfg_meta_main_folder')?.value.trim() || '[ยังไม่ระบุโฟลเดอร์]';
    const subRange = document.getElementById('cfg_meta_subfolders')?.value.trim() || 'ทั้งหมด';
    const startDate = document.getElementById('cfg_meta_start_date')?.value.trim() || 'วันนี้';
    const startTime = document.getElementById('cfg_meta_start_time')?.value.trim() || '18:00';
    tooltipScanMeta.innerHTML = `🔍 <strong>ขั้นตอนการสแกนและจับคู่ข้อมูล:</strong><br>
1. สแกนโฟลเดอร์หลัก: <code>${metaFolder}</code><br>
2. เลือกโฟลเดอร์ย่อย: <code>${subRange}</code><br>
3. ตรวจจับไฟล์วิดีโอ (.mp4) และไฟล์ Caption (.txt) ในแต่ละโฟลเดอร์<br>
4. คำนวณวัน-เวลาโพสต์เริ่มต้น: <code>${startDate} ${startTime}</code><br>
5. แสดงผลในตารางคิวให้ตรวจสอบและแก้ไขก่อนเริ่มรัน`;
  }

  const tooltipRunMeta = document.getElementById('tooltip_runMetaAutoPostBtn');
  if (tooltipRunMeta) {
    tooltipRunMeta.innerHTML = `🚀 <strong>รัน Auto Post ตามคิว:</strong><br>
1. ตรวจสอบคิวโพสต์ที่เตรียมไว้ (${metaPostQueue.length} รายการ)<br>
2. ควบคุมเบราว์เซอร์ส่งโพสต์ไปยัง Facebook / Meta ตามลำดับและเวลาที่กำหนด<br>
3. แสดงความคืบหน้าแบบ Real-time บน Console`;
  }

  const tooltipScanFacebook = document.getElementById('tooltip_btnScanFacebookBatch');
  if (tooltipScanFacebook) {
    const fbFolder = document.getElementById('cfg_facebook_main_folder')?.value.trim() || '[ยังไม่ระบุโฟลเดอร์]';
    const subRange = document.getElementById('cfg_facebook_subfolders')?.value.trim() || 'ทั้งหมด';
    const startDate = document.getElementById('cfg_facebook_start_date')?.value.trim() || 'วันนี้';
    tooltipScanFacebook.innerHTML = `🔍 <strong>ขั้นตอนการสแกนและจับคู่ข้อมูล:</strong><br>
1. สแกนโฟลเดอร์หลัก: <code>${fbFolder}</code><br>
2. เลือกโฟลเดอร์ย่อย: <code>${subRange}</code><br>
3. ตรวจจับไฟล์วิดีโอ (.mp4) และไฟล์ Caption (.txt) ในแต่ละโฟลเดอร์<br>
4. คำนวณวัน-เวลาโพสต์เริ่มต้น: <code>${startDate}</code><br>
5. แสดงผลในตารางคิวให้ตรวจสอบและแก้ไขก่อนเริ่มรัน`;
  }

  const tooltipRunFacebook = document.getElementById('tooltip_runFacebookAutoPostBtn');
  if (tooltipRunFacebook) {
    tooltipRunFacebook.innerHTML = `🚀 <strong>รัน Auto Post ตามคิว:</strong><br>
1. ตรวจสอบคิวโพสต์ที่เตรียมไว้ (${facebookPostQueue.length} รายการ)<br>
2. ควบคุมเบราว์เซอร์ส่งโพสต์ไปยัง Facebook ตามลำดับและเวลาที่กำหนด<br>
3. แสดงความคืบหน้าแบบ Real-time บน Console`;
  }

  const tooltipForceStopFacebook = document.getElementById('tooltip_btnFacebookForceStop');
  if (tooltipForceStopFacebook) {
    tooltipForceStopFacebook.innerHTML = `🛑 <strong>Force Stop:</strong><br>หยุดกระบวนการรัน Facebook Auto Post ทันที`;
  }
}

async function loadSettings() {
  const data = await jsonFetch('/api/settings');
  const urls = data.urls || ['', '', ''];
  document.getElementById('startupUrl1').value = urls[0] || '';
  document.getElementById('startupUrl2').value = urls[1] || '';
  document.getElementById('startupUrl3').value = urls[2] || '';
  updateTooltips();
}

async function saveSettings() {
  const msg = document.getElementById('settingsMsg');
  msg.classList.remove('error');
  msg.textContent = '';
  try {
    const url1 = document.getElementById('startupUrl1').value.trim();
    const url2 = document.getElementById('startupUrl2').value.trim();
    const url3 = document.getElementById('startupUrl3').value.trim();
    const res = await jsonFetch('/api/settings', {
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        urls: [url1, url2, url3]
      }),
    });
    if (res.ok) {
      msg.textContent = 'บันทึกเว็บไซต์เริ่มต้นเรียบร้อยแล้ว';
      await loadProfiles();
    } else {
      throw new Error(res.detail || 'บันทึกไม่สำเร็จ');
    }
  } catch (e) { 
    msg.textContent = e.message; 
    msg.classList.add('error'); 
  }
}

function splitUrls(text) { return text.split('\n').map(x => x.trim()).filter(Boolean); }
function fillProfileForm(profile) {
  if (!profile) return;
  document.getElementById('profileName').value = profile.name || '';
  document.getElementById('debugPort').value = profile.debug_port || 9222;
  document.getElementById('startupUrls').value = (profile.startup_urls || []).join('\n');
}

async function loadProfiles() {
  const data = await jsonFetch('/api/profiles');
  profileCache = data.profiles || [];
  const select = document.getElementById('profileSelect');
  select.innerHTML = '';
  for (const p of profileCache) {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = `${p.name} (port ${p.debug_port})`;
    if (p.name === data.selected_profile) opt.selected = true;
    select.appendChild(opt);
  }
  const selected = profileCache.find(x => x.name === select.value) || profileCache[0];
  fillProfileForm(selected);
  await updatePortStatus();
  updateTooltips();
}

async function createProfile() {
  const msg = document.getElementById('modalProfileMsg'); msg.classList.remove('error');
  const name = document.getElementById('profileName').value.trim();
  const port = Number(document.getElementById('debugPort').value || 9222);

  if (!name) {
    msg.textContent = 'Profile name is required';
    msg.classList.add('error');
    return;
  }

  // Frontend duplication checks
  if (profileCache.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    msg.textContent = `Profile name "${name}" already exists`;
    msg.classList.add('error');
    return;
  }
  if (profileCache.some(p => Number(p.debug_port) === port)) {
    msg.textContent = `Port ${port} is already used by another profile`;
    msg.classList.add('error');
    return;
  }

  try {
    const browserType = document.getElementById('profileBrowserType').value;
    await jsonFetch('/api/profiles/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        debug_port: port,
        startup_urls: splitUrls(document.getElementById('startupUrls').value),
        browser_type: browserType,
      }),
    });
    msg.textContent = 'Profile created successfully!'; 
    await loadProfiles();
  } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
}

async function updateProfile() {
  const msg = document.getElementById('modalProfileMsg'); msg.classList.remove('error');
  const nameInput = document.getElementById('profileName');
  const oldName = nameInput.dataset.oldName || '';
  const newName = nameInput.value.trim();
  const port = Number(document.getElementById('debugPort').value || 9222);

  if (!newName) {
    msg.textContent = 'Profile name is required';
    msg.classList.add('error');
    return;
  }

  // Frontend duplication checks
  if (oldName.toLowerCase() !== newName.toLowerCase() && profileCache.some(p => p.name.toLowerCase() === newName.toLowerCase())) {
    msg.textContent = `Profile name "${newName}" already exists`;
    msg.classList.add('error');
    return;
  }
  if (profileCache.some(p => p.name !== oldName && Number(p.debug_port) === port)) {
    msg.textContent = `Port ${port} is already used by another profile`;
    msg.classList.add('error');
    return;
  }

  try {
    const browserType = document.getElementById('profileBrowserType').value;
    await jsonFetch('/api/profiles/update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        old_name: oldName,
        new_name: newName,
        debug_port: port,
        startup_urls: splitUrls(document.getElementById('startupUrls').value),
        browser_type: browserType,
      }),
    });
    msg.textContent = 'Profile updated successfully!';
    nameInput.dataset.oldName = newName;
    await loadProfiles();
  } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
}

async function setDefaultProfile() {
  const msg = document.getElementById('profileMsg'); msg.classList.remove('error');
  try {
    const name = document.getElementById('profileSelect').value;
    await jsonFetch('/api/profiles/select', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
    });
    msg.textContent = `Default profile set: ${name}`;
  } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
}

async function launchProfile() {
  const msg = document.getElementById('profileMsg'); msg.classList.remove('error');
  try {
    const name = document.getElementById('profileSelect').value;
    const data = await jsonFetch('/api/profiles/launch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
    });
    msg.textContent = data.message || `เปิด ${name} ที่ port ${data.debug_port} แล้ว`;
  } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
}



async function updatePortStatus() {
  const badge = document.getElementById('portStatusBadge');
  const select = document.getElementById('profileSelect');
  const launchBtn = document.getElementById('launchProfile');
  const closeBtn = document.getElementById('closeBrowser');

  // Sidebar navigation elements
  const tabBrowserSetup = document.getElementById('tabBrowserSetupBtn');
  const tabImageGen = document.getElementById('tabImageGenBtn');
  const tabVideoGen = document.getElementById('tabVideoGenBtn');
  const tabVideoHelper = document.getElementById('tabVideoHelperBtn');
  const tabSeedanceGen = document.getElementById('tabSeedanceGenBtn');
  const tabMetaAutoPost = document.getElementById('tabMetaAutoPostBtn');
  const tabShopeeAffiliate = document.getElementById('tabShopeeAffiliateBtn');
  
  const sidebarSummary = document.getElementById('sidebar_profile_summary');
  const sidebarProfileName = document.getElementById('sidebar_active_profile_name');
  const sidebarProfilePort = document.getElementById('sidebar_active_profile_port');
  const browserStatusDot = document.getElementById('sidebar_browser_status_dot');

  const otherTabs = [tabImageGen, tabVideoGen, tabVideoHelper, tabSeedanceGen];

  if (!select || !select.value) {
    if (badge) {
      badge.textContent = 'No Profile';
      badge.className = 'status-badge offline';
    }
    if (closeBtn) closeBtn.style.display = 'none';
    
    // Lock sidebar tabs
    otherTabs.forEach(btn => {
      if (btn) {
        btn.classList.add('locked');
        btn.disabled = true;
      }
    });
    if (sidebarSummary) sidebarSummary.style.display = 'none';
    if (browserStatusDot) browserStatusDot.style.background = '#a0aec0';
    return;
  }

  const selected = profileCache.find(x => x.name === select.value);
  const port = selected ? selected.debug_port : 9222;

  let isOnline = false;
  try {
    const data = await jsonFetch(`/api/profiles/status?port=${port}`);
    isOnline = !!data.online;
  } catch (e) {
    isOnline = false;
  }

  if (isOnline) {
    if (badge) {
      badge.textContent = `Online (Port ${port})`;
      badge.className = 'status-badge online';
    }
    if (select) select.disabled = true;

    if (launchBtn) {
      launchBtn.disabled = true;
      const btnText = launchBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'Profile Running';
      else launchBtn.textContent = 'Profile Running';
      launchBtn.style.background = 'rgba(72, 187, 120, 0.4)';
    }
    if (closeBtn) closeBtn.style.display = 'inline-block';

    // Unlock sidebar tabs
    otherTabs.forEach(btn => {
      if (btn) {
        btn.classList.remove('locked');
        btn.disabled = false;
      }
    });
    
    // Show summary in sidebar
    if (sidebarSummary) sidebarSummary.style.display = 'block';
    if (sidebarProfileName) sidebarProfileName.textContent = select.value;
    if (sidebarProfilePort) sidebarProfilePort.textContent = `Port ${port}`;
    if (browserStatusDot) browserStatusDot.style.background = '#48bb78';

    // Auto navigate to the first locked tab (Image Gen) if currently on Browser Setup
    if (window.isTabNavigationInitialized && tabBrowserSetup && tabBrowserSetup.classList.contains('active')) {
      if (tabImageGen) tabImageGen.click();
    }
  } else {
    if (badge) {
      badge.textContent = `Offline (Port ${port})`;
      badge.className = 'status-badge offline';
    }
    if (select) select.disabled = false;

    if (launchBtn) {
      launchBtn.disabled = false;
      const btnText = launchBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = '🚀 Launch Profile & Open Dashboard';
      else launchBtn.textContent = '🚀 Launch Profile & Open Dashboard';
      launchBtn.style.background = '';
    }
    if (closeBtn) closeBtn.style.display = 'none';

    // Lock sidebar tabs
    otherTabs.forEach(btn => {
      if (btn) {
        btn.classList.add('locked');
        btn.disabled = true;
      }
    });
    if (sidebarSummary) sidebarSummary.style.display = 'none';
    if (browserStatusDot) browserStatusDot.style.background = '#a0aec0';

    // Force navigate back to Browser Setup tab
    if (tabBrowserSetup && !tabBrowserSetup.classList.contains('active')) {
      tabBrowserSetup.click();
    }
  }
}

async function testProvider(provider, keyInputId, msgId) {
  const key = document.getElementById(keyInputId).value.trim();
  const msg = document.getElementById(msgId); msg.classList.remove('error');
  if (!key) { msg.textContent = 'Please enter API key'; msg.classList.add('error'); return; }
  try {
    const data = await jsonFetch('/api/test-provider', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, api_key: key }),
    });
    msg.textContent = data.ok ? `Connected (${provider})` : `Failed (${provider})`;
  } catch (e) { msg.textContent = e.message; msg.classList.add('error'); }
}

function initModal() {
  const modal = document.getElementById('settingsModal');
  document.getElementById('openSettings').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('closeSettings').addEventListener('click', () => modal.classList.add('hidden'));

  const pModal = document.getElementById('profileModal');
  const modalTitle = pModal.querySelector('h3');
  const createBtn = document.getElementById('createProfile');
  const updateBtn = document.getElementById('updateProfile');
  const nameInput = document.getElementById('profileName');
  const portInput = document.getElementById('debugPort');
  const urlsInput = document.getElementById('startupUrls');
  const msg = document.getElementById('modalProfileMsg');

  // Add Profile button clicked
  document.getElementById('addProfileBtn').addEventListener('click', () => {
    modalTitle.textContent = 'Add New Chrome Profile';
    msg.textContent = '';
    msg.classList.remove('error');
    
    // Clear inputs
    nameInput.value = '';
    nameInput.readOnly = false;
    nameInput.disabled = false;
    portInput.value = '9222';
    urlsInput.value = 'https://chatgpt.com\nhttps://gemini.google.com/app';
    document.getElementById('profileBrowserType').value = 'canary';
    
    // Toggle buttons
    createBtn.style.display = 'inline-block';
    updateBtn.style.display = 'none';
    
    pModal.classList.remove('hidden');
  });

  // Edit Profile button clicked
  document.getElementById('editProfileBtn').addEventListener('click', () => {
    const selectedName = document.getElementById('profileSelect').value;
    if (!selectedName) {
      alert('Please create or select a profile first.');
      return;
    }
    const selected = profileCache.find(x => x.name === selectedName);
    if (!selected) return;

    modalTitle.textContent = 'Edit Chrome Profile';
    msg.textContent = '';
    msg.classList.remove('error');
    
    // Pre-fill inputs
    nameInput.value = selected.name;
    nameInput.dataset.oldName = selected.name; // Keep old name reference
    nameInput.readOnly = false; // Allow editing profile name
    nameInput.disabled = false;
    portInput.value = selected.debug_port || 9222;
    urlsInput.value = (selected.startup_urls || []).join('\n');
    document.getElementById('profileBrowserType').value = selected.browser_type || 'chrome';
    
    // Toggle buttons
    createBtn.style.display = 'none';
    updateBtn.style.display = 'inline-block';
    
    pModal.classList.remove('hidden');
  });

  document.getElementById('closeProfileModal').addEventListener('click', () => pModal.classList.add('hidden'));
}

async function disconnectProfile() {
  const msg = document.getElementById('profileMsg');
  if (msg) {
    msg.classList.remove('error');
    msg.textContent = 'Disconnecting profile...';
  }
  try {
    await jsonFetch('/api/profiles/close', { method: 'POST' });
    if (msg) msg.textContent = 'Chrome profile disconnected successfully.';
    await updatePortStatus();
  } catch (e) {
    if (msg) {
      msg.textContent = e.message;
      msg.classList.add('error');
    }
  }
}

async function deleteProfile() {
  const select = document.getElementById('profileSelect');
  if (!select || !select.value) {
    showToast('Please select a profile to delete.', 'error');
    return;
  }
  const name = select.value;
  if (!confirm(`Are you sure you want to delete the profile "${name}"? This action cannot be undone.`)) {
    return;
  }
  const msg = document.getElementById('profileMsg');
  if (msg) {
    msg.classList.remove('error');
    msg.textContent = `Deleting profile "${name}"...`;
  }
  try {
    const res = await jsonFetch('/api/profiles/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    showToast(res.message, 'success');
    if (msg) msg.textContent = res.message;
    await loadProfiles();
    if (select && res.next_profile) {
      select.value = res.next_profile;
      select.dispatchEvent(new Event('change'));
    }
  } catch (e) {
    showToast(e.message, 'error');
    if (msg) {
      msg.textContent = e.message;
      msg.classList.add('error');
    }
  }
}

document.getElementById('saveSettings').addEventListener('click', saveSettings);
document.getElementById('createProfile').addEventListener('click', createProfile);
document.getElementById('updateProfile').addEventListener('click', updateProfile);
document.getElementById('setProfile').addEventListener('click', setDefaultProfile);
document.getElementById('launchProfile').addEventListener('click', launchProfile);
document.getElementById('closeBrowser').addEventListener('click', async () => {
  const select = document.getElementById('profileSelect');
  const selected = (profileCache || []).find(x => x.name === select?.value);
  const port = selected ? Number(selected.debug_port || 9222) : 9222;
  const msg = document.getElementById('profileMsg'); 
  if (msg) {
    msg.classList.remove('error');
    msg.textContent = 'Closing browser...';
  }
  try {
    const res = await jsonFetch('/api/profiles/close', {
      method: 'POST',
      body: JSON.stringify({ port })
    });
    if (res && res.ok) {
      if (msg) msg.textContent = `ปิด Browser ที่ port ${port} สำเร็จ`;
      updatePortStatus();
    } else {
      if (msg) msg.textContent = `ไม่พบ Browser ที่เปิดอยู่บน port ${port}`;
      updatePortStatus();
    }
  } catch (err) {
    if (msg) {
      msg.textContent = `เกิดข้อผิดพลาด: ${err.message}`;
      msg.classList.add('error');
    }
  }
});
document.getElementById('deleteProfileBtn').addEventListener('click', deleteProfile);
document.getElementById('profileSelect').addEventListener('change', () => {
  const selected = profileCache.find(x => x.name === document.getElementById('profileSelect').value);
  fillProfileForm(selected);
  updatePortStatus();
  updateTooltips();
});

// Setup real-time listeners to update tooltips on config changes
const inputsToListen = [
  'firstTimeWaitingInput',
  'checkIntervalInput',
  'maxChecksInput',
  'cfg_video_wait_seconds',
  'chatgptUrlInput',
  'chatgptChatModeSelect',
  'videoCombineSubFoldersText',
  'videoPrefixText',
  'viewChannelFolderText',
  'cfg_meta_page_url',
  'cfg_meta_main_folder',
  'cfg_meta_subfolders',
  'cfg_meta_video_prefix',
  'cfg_meta_start_date',
  'cfg_meta_start_hour',
  'cfg_facebook_page_url',
  'cfg_facebook_main_folder',
  'cfg_facebook_subfolders',
  'cfg_facebook_video_prefix',
  'cfg_facebook_start_date',
  'cfg_facebook_start_hour',
  'startupUrl1',
  'startupUrl2',
  'startupUrl3'
];
inputsToListen.forEach(id => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('input', updateTooltips);
    el.addEventListener('change', updateTooltips);
  }
});

// --- Workflow Tab and API integrations ---

// Tab Switching
function initTabNavigation() {
  const btnBrowserSetup = document.getElementById('tabBrowserSetupBtn');
  const btnImageGen = document.getElementById('tabImageGenBtn');
  const btnVideoGen = document.getElementById('tabVideoGenBtn');
  const btnWorkflow = document.getElementById('tabWorkflowBtn');
  const btnVideoHelper = document.getElementById('tabVideoHelperBtn');
  const btnSeedanceGen = document.getElementById('tabSeedanceGenBtn');
  const btnFacebookAutoPost = document.getElementById('tabFacebookAutoPostBtn');
  const btnMetaAutoPost = document.getElementById('tabMetaAutoPostBtn');
  const btnShopeeAffiliate = document.getElementById('tabShopeeAffiliateBtn');
  
  const viewBrowserSetup = document.getElementById('browserSetupView');
  const viewImageGen = document.getElementById('imageGenView');
  const viewVideoGen = document.getElementById('videoGenView');
  const viewWorkflow = document.getElementById('workflowBotView');
  const viewVideoHelper = document.getElementById('videoHelperView');
  const viewSeedanceGen = document.getElementById('seedanceGenView');
  const viewFacebookAutoPost = document.getElementById('facebookAutoPostView');
  const viewMetaAutoPost = document.getElementById('metaAutoPostView');
  const viewShopeeAffiliate = document.getElementById('shopeeAffiliateView');

  const tabs = [
    { btn: btnBrowserSetup, view: viewBrowserSetup, onLoad: null },
    { btn: btnImageGen, view: viewImageGen, onLoad: loadImagePrompts },
    { btn: btnVideoGen, view: viewVideoGen, onLoad: loadVideoPrompts },
    { btn: btnWorkflow, view: viewWorkflow, onLoad: loadConfig },
    { btn: btnVideoHelper, view: viewVideoHelper, onLoad: loadConfig },
    { btn: btnSeedanceGen, view: viewSeedanceGen, onLoad: () => {
      const savedClear = localStorage.getItem('seedance_clear_mode') || 'both';
      if (typeof setSeedanceClearMode === 'function') setSeedanceClearMode(savedClear, false);
    } },
    { btn: btnFacebookAutoPost, view: viewFacebookAutoPost, onLoad: () => { loadConfig(); if (typeof updateFacebookFolderModeUI === 'function') updateFacebookFolderModeUI(); } },
    { btn: btnMetaAutoPost, view: viewMetaAutoPost, onLoad: loadConfig },
    { btn: btnShopeeAffiliate, view: viewShopeeAffiliate, onLoad: loadConfig }
  ];

  tabs.forEach(tab => {
    if (!tab.btn) return;
    tab.btn.addEventListener('click', () => {
      // If locked, prevent click
      if (tab.btn.classList.contains('locked')) return;

      tabs.forEach(t => {
        if (t.btn) t.btn.classList.remove('active');
        if (t.view) t.view.classList.add('hidden');
      });
      tab.btn.classList.add('active');
      if (tab.view) tab.view.classList.remove('hidden');
      if (tab.onLoad) tab.onLoad();
      
      // Update Header Title
      const titleEl = document.getElementById('activeViewTitle');
      if (titleEl) {
        const textSpan = tab.btn.querySelector('.nav-text');
        titleEl.textContent = textSpan ? textSpan.textContent : tab.btn.textContent;
      }

      // Control Flow Kit polling based on active tab
      if (tab.btn === btnVideoGen) {
        const mode = document.getElementById('cfg_video_gen_mode')?.value || 'selenium';
        if (mode === 'flow_kit') {
          startFlowKitPolling();
        }
      } else {
        stopFlowKitPolling();
      }

      // Save active tab ID to localStorage
      localStorage.setItem('activeNavigationTab', tab.btn.id);
    });
  });

}

function restoreSavedTab() {
  const btnBrowserSetup = document.getElementById('tabBrowserSetupBtn');
  const btnImageGen = document.getElementById('tabImageGenBtn');
  const btnVideoGen = document.getElementById('tabVideoGenBtn');
  const btnWorkflow = document.getElementById('tabWorkflowBtn');
  const btnVideoHelper = document.getElementById('tabVideoHelperBtn');
  const btnSeedanceGen = document.getElementById('tabSeedanceGenBtn');
  const btnFacebookAutoPost = document.getElementById('tabFacebookAutoPostBtn');
  const btnMetaAutoPost = document.getElementById('tabMetaAutoPostBtn');
  const btnShopeeAffiliate = document.getElementById('tabShopeeAffiliateBtn');

  const viewBrowserSetup = document.getElementById('browserSetupView');
  const viewImageGen = document.getElementById('imageGenView');
  const viewVideoGen = document.getElementById('videoGenView');
  const viewWorkflow = document.getElementById('workflowBotView');
  const viewVideoHelper = document.getElementById('videoHelperView');
  const viewSeedanceGen = document.getElementById('seedanceGenView');
  const viewFacebookAutoPost = document.getElementById('facebookAutoPostView');
  const viewMetaAutoPost = document.getElementById('metaAutoPostView');
  const viewShopeeAffiliate = document.getElementById('shopeeAffiliateView');

  const tabs = [
    { btn: btnBrowserSetup, view: viewBrowserSetup, onLoad: null },
    { btn: btnImageGen, view: viewImageGen, onLoad: loadImagePrompts },
    { btn: btnVideoGen, view: viewVideoGen, onLoad: loadVideoPrompts },
    { btn: btnWorkflow, view: viewWorkflow, onLoad: loadConfig },
    { btn: btnVideoHelper, view: viewVideoHelper, onLoad: loadConfig },
    { btn: btnSeedanceGen, view: viewSeedanceGen, onLoad: loadConfig },
    { btn: btnFacebookAutoPost, view: viewFacebookAutoPost, onLoad: loadConfig },
    { btn: btnMetaAutoPost, view: viewMetaAutoPost, onLoad: loadConfig },
    { btn: btnShopeeAffiliate, view: viewShopeeAffiliate, onLoad: loadConfig }
  ];

  const savedTabId = localStorage.getItem('activeNavigationTab');
  if (savedTabId) {
    const savedTab = tabs.find(t => t.btn && t.btn.id === savedTabId);
    if (savedTab && savedTab.btn && !savedTab.btn.classList.contains('locked')) {
      savedTab.btn.click();
    } else {
      if (btnBrowserSetup) btnBrowserSetup.click();
    }
  } else {
    if (btnBrowserSetup) btnBrowserSetup.click();
  }
  window.isTabNavigationInitialized = true;
}

// Load and populate configuration
async function loadConfig() {
  try {
    const config = await jsonFetch('/api/config');
    loadVideoPresets(config.video_presets);
    loadFlowVideoPresets(config.flow_video_presets);
    loadFlowPoPresets(config.flow_po_presets);
    loadSeedancePresets(config.seedance_presets);
    if (typeof loadFacebookPresets === 'function') loadFacebookPresets(config.facebook_presets || config.meta_presets);
    loadMetaPresets(config.meta_presets);
    if (typeof loadShopeePresets === 'function') loadShopeePresets(config.shopee_presets);
    const folderInput = document.getElementById('cfg_folder_name');
    if (folderInput) folderInput.value = config.folder_name || '';
    const localInput = document.getElementById('cfg_local_path');
    if (localInput) localInput.value = config.local_path || '';
    const remoteInput = document.getElementById('cfg_remote_path');
    if (remoteInput) remoteInput.value = config.remote_path || '';
    
    videoPrefixCombine = config.video_prefix_combine !== undefined ? config.video_prefix_combine : (config.video_prefix || '');
    
    const vPref = document.getElementById('videoPrefixText');
    if (vPref) {
      vPref.value = videoPrefixCombine;
    }
    
    const vSpeed = document.getElementById('videoSpeedText');
    if (vSpeed) vSpeed.value = config.video_speed || '1.0';
    
    const vChanFolder = document.getElementById('viewChannelFolderText');
    if (vChanFolder) vChanFolder.value = config.view_channel_folder || '';

    const vCombineBatchMode = document.getElementById('videoCombineBatchMode');
    if (vCombineBatchMode) {
      vCombineBatchMode.checked = !!config.view_channel_combine_batch_mode;
    }

    const vCombineSubFolders = document.getElementById('videoCombineSubFoldersText');
    if (vCombineSubFolders) {
      vCombineSubFolders.value = config.view_channel_combine_sub_folders || '';
    }

    updateCombineBatchUI();
    
    const vChanAudio = document.getElementById('viewChannelAudioPath');
    if (vChanAudio) vChanAudio.value = config.view_channel_audio_path || '';
    
    const vChanAudioBoost = document.getElementById('viewChannelAudioBoost');
    if (vChanAudioBoost) vChanAudioBoost.value = config.view_channel_audio_boost || '';
    
    const vChanVideoAudioBoost = document.getElementById('viewChannelVideoAudioBoost');
    if (vChanVideoAudioBoost) vChanVideoAudioBoost.value = config.view_channel_video_audio_boost || '';
    
    const vChanContrast = document.getElementById('viewChannelContrast');
    if (vChanContrast) vChanContrast.value = config.view_channel_contrast || '1.10';
    
    const vChanSaturation = document.getElementById('viewChannelSaturation');
    if (vChanSaturation) vChanSaturation.value = config.view_channel_saturation || '1.80';
    
    const vChanBrightness = document.getElementById('viewChannelBrightness');
    if (vChanBrightness) vChanBrightness.value = config.view_channel_brightness || '0.01';
    
    const vChanGamma = document.getElementById('viewChannelGamma');
    if (vChanGamma) vChanGamma.value = config.view_channel_gamma || '1.02';
    
    const vChanUnsharp = document.getElementById('viewChannelUnsharp');
    if (vChanUnsharp) vChanUnsharp.value = config.view_channel_unsharp || '5:5:0.7:3:3:0.3';
    
    if (config.view_channel_durations && Array.isArray(config.view_channel_durations)) {
      syncDurationFields(config.view_channel_durations.length);
      config.view_channel_durations.forEach((val, idx) => {
        const d = document.getElementById(`viewDur${idx + 1}`);
        if (d) {
          d.value = val !== null && val !== undefined ? val : '';
        }
      });
    } else {
      syncDurationFields(5);
    }

    const lakornPathInput = document.getElementById('cfg_lakorn_path');
    if (lakornPathInput) lakornPathInput.value = config.lakorn_path || '';
    const lakornTonInput = document.getElementById('cfg_lakorn_ton');
    if (lakornTonInput) lakornTonInput.value = config.lakorn_ton || '';
    const lakornEpInput = document.getElementById('cfg_lakorn_ep');
    if (lakornEpInput) lakornEpInput.value = config.lakorn_ep || '';

    // Load watermark config defaults
    const vWatermarkText = document.getElementById('videoWatermarkText');
    if (vWatermarkText) vWatermarkText.value = config.video_watermark_text || '';

    const vWatermarkFont = document.getElementById('videoWatermarkFont');
    if (vWatermarkFont) vWatermarkFont.value = config.video_watermark_font || 'arial';

    const vWatermarkPos = document.getElementById('videoWatermarkPosition');
    if (vWatermarkPos) vWatermarkPos.value = config.video_watermark_position || 'bottom-right';

    const vWatermarkOpacity = document.getElementById('videoWatermarkOpacity');
    if (vWatermarkOpacity) vWatermarkOpacity.value = config.video_watermark_opacity || '0.5';

    const vWatermarkFontSize = document.getElementById('videoWatermarkFontSize');
    if (vWatermarkFontSize) vWatermarkFontSize.value = config.video_watermark_font_size || '72';

    const vWatermarkColor = document.getElementById('videoWatermarkColor');
    if (vWatermarkColor) vWatermarkColor.value = config.video_watermark_color || '#ffffff';

    const vWatermarkColorHex = document.getElementById('videoWatermarkColorHex');
    if (vWatermarkColorHex) vWatermarkColorHex.value = config.video_watermark_color || '#ffffff';

    const vWatermarkBorderWidth = document.getElementById('videoWatermarkBorderWidth');
    if (vWatermarkBorderWidth) vWatermarkBorderWidth.value = config.video_watermark_border_width !== undefined ? config.video_watermark_border_width : '0';
    
    applyVideoPreset('');

    // Meta Auto Post Defaults
    const metaPageUrl = document.getElementById('cfg_meta_page_url');
    if (metaPageUrl) metaPageUrl.value = config.meta_page_url || '';

    const metaMainFolder = document.getElementById('cfg_meta_main_folder');
    if (metaMainFolder) metaMainFolder.value = config.meta_main_folder || '';

    const metaSubfolders = document.getElementById('cfg_meta_subfolders');
    if (metaSubfolders) metaSubfolders.value = config.meta_subfolders || '';

    const metaVideoPrefix = document.getElementById('cfg_meta_video_prefix');
    if (metaVideoPrefix) metaVideoPrefix.value = config.meta_video_prefix || 'combined';

    const metaStartDate = document.getElementById('cfg_meta_start_date');
    if (metaStartDate) {
      if (config.meta_start_date) {
        metaStartDate.value = config.meta_start_date;
      } else if (!metaStartDate.value) {
        const today = new Date().toISOString().split('T')[0];
        metaStartDate.value = today;
      }
    }

    const metaStartHour = document.getElementById('cfg_meta_start_hour');
    if (metaStartHour) {
      if (config.meta_start_hour !== undefined) {
        metaStartHour.value = config.meta_start_hour;
      } else if (config.meta_start_time) {
        const h = parseInt(config.meta_start_time.split(':')[0], 10);
        metaStartHour.value = isNaN(h) ? 18 : h;
      } else {
        metaStartHour.value = 18;
      }
    }

    // Facebook Auto Post Defaults
    const fbPageUrl = document.getElementById('cfg_facebook_page_url');
    if (fbPageUrl) fbPageUrl.value = config.facebook_page_url || config.meta_page_url || '';

    const fbMainFolder = document.getElementById('cfg_facebook_main_folder');
    if (fbMainFolder) fbMainFolder.value = config.facebook_main_folder || config.meta_main_folder || '';

    const fbSubfolders = document.getElementById('cfg_facebook_subfolders');
    if (fbSubfolders) fbSubfolders.value = config.facebook_subfolders || config.meta_subfolders || '';

    const fbVideoPrefix = document.getElementById('cfg_facebook_video_prefix');
    if (fbVideoPrefix) fbVideoPrefix.value = config.facebook_video_prefix || config.meta_video_prefix || 'combined';

    const fbStartDate = document.getElementById('cfg_facebook_start_date');
    if (fbStartDate) {
      if (config.facebook_start_date) {
        fbStartDate.value = config.facebook_start_date;
      } else if (!fbStartDate.value) {
        const today = new Date().toISOString().split('T')[0];
        fbStartDate.value = today;
      }
    }

    const fbStartHour = document.getElementById('cfg_facebook_start_hour');
    if (fbStartHour) {
      if (config.facebook_start_hour !== undefined) {
        fbStartHour.value = config.facebook_start_hour;
      } else {
        fbStartHour.value = 18;
      }
    }

    loadMetaPresets(config.meta_presets);
    if (typeof loadFacebookPresets === 'function') loadFacebookPresets(config.facebook_presets || config.meta_presets);
    
    // Shopee Affiliate Defaults
    const shopeeMainFolder = document.getElementById('cfg_shopee_main_folder');
    if (shopeeMainFolder) {
      const defShopeeFolder = config.shopee_main_folder || localStorage.getItem('shopee_default_main_folder') || '';
      if (defShopeeFolder && !shopeeMainFolder.value) {
        shopeeMainFolder.value = defShopeeFolder;
      }
    }
    const shopeeDelayMin = document.getElementById('cfg_shopee_delay_min');
    if (shopeeDelayMin) {
      const defDelayMin = config.shopee_delay_min !== undefined ? config.shopee_delay_min : localStorage.getItem('shopee_default_delay_min');
      if (defDelayMin !== null && defDelayMin !== undefined && defDelayMin !== '') {
        shopeeDelayMin.value = defDelayMin;
      }
    }
    const shopeeDelayMax = document.getElementById('cfg_shopee_delay_max');
    if (shopeeDelayMax) {
      const defDelayMax = config.shopee_delay_max !== undefined ? config.shopee_delay_max : localStorage.getItem('shopee_default_delay_max');
      if (defDelayMax !== null && defDelayMax !== undefined && defDelayMax !== '') {
        shopeeDelayMax.value = defDelayMax;
      }
    }
    const shopeeSubfolders = document.getElementById('cfg_shopee_subfolders');
    if (shopeeSubfolders) {
      const savedSub = localStorage.getItem('shopee_subfolders');
      if (savedSub !== null && savedSub !== undefined && !shopeeSubfolders.value) {
        shopeeSubfolders.value = savedSub;
      }
    }
    if (typeof loadShopeePresets === 'function') loadShopeePresets(config.shopee_presets);
    loadSeedancePresets(config.seedance_presets);
    
    updateTooltips();
    if (typeof updateDurationsSum === 'function') {
      updateDurationsSum();
    }
  } catch (e) {
    writeConsoleLine(`Failed to load config: ${e.message}`, 'error', 'imageConsole');
  }
}



function updateImageGenButtonsState() {
  const inputs = Array.from(document.querySelectorAll('.image-prompt-input')).map(x => x.value.trim()).filter(Boolean);
  const geminiBtn = document.getElementById('btn_step3_gemini');
  const chatgptBtn = document.getElementById('btn_step3_chatgpt');
  const hasText = inputs.length > 0;
  
  if (geminiBtn) geminiBtn.disabled = !hasText;
  if (chatgptBtn) chatgptBtn.disabled = !hasText;

  const badge = document.getElementById('imagePromptCountBadge');
  if (badge) {
    badge.textContent = `${inputs.length} Prompts`;
  }
}

function updateRowStatus(row, status) {
  const badge = row.querySelector('.row-status');
  if (!badge) return;

  badge.textContent = status;
  if (status === 'Not start') {
    badge.style.background = 'rgba(255, 255, 255, 0.05)';
    badge.style.borderColor = 'rgba(255, 255, 255, 0.1)';
    badge.style.color = 'rgba(255, 255, 255, 0.6)';
  } else if (status === 'Generating...' || status === 'Preparing...') {
    badge.style.background = 'rgba(58, 160, 255, 0.15)';
    badge.style.borderColor = 'rgba(58, 160, 255, 0.25)';
    badge.style.color = '#8da6ff';
  } else if (status === 'Prepared') {
    badge.style.background = 'rgba(237, 137, 54, 0.18)';
    badge.style.borderColor = 'rgba(237, 137, 54, 0.3)';
    badge.style.color = '#ed8936';
  } else if (status === 'Done') {
    badge.style.background = 'rgba(72, 187, 120, 0.18)';
    badge.style.borderColor = 'rgba(72, 187, 120, 0.3)';
    badge.style.color = '#68d391';
  } else if (status === 'Failed') {
    badge.style.background = 'rgba(245, 101, 101, 0.18)';
    badge.style.borderColor = 'rgba(245, 101, 101, 0.3)';
    badge.style.color = '#fc8181';
  }
}

// Dynamic Prompt Rows for Tab 2 Image Generation
function imagePromptRowTemplate(text = '') {
  const row = document.createElement('div');
  row.className = 'prompt-row';
  row.style.display = 'flex';
  row.style.flexDirection = 'column';
  row.style.gap = '8px';
  row.style.background = 'rgba(15, 21, 48, 0.4)';
  row.style.border = '1px solid rgba(255, 255, 255, 0.08)';
  row.style.borderRadius = '12px';
  row.style.padding = '12px';
  
  row.innerHTML = `
    <textarea class="image-prompt-input" rows="8" style="margin-bottom:0; width: 100%;" placeholder="เช่น A cute baby lion, isolated background...">${text.replace(/</g, '&lt;')}</textarea>
    <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; margin-top: 4px;">
      <span class="row-status" style="font-size: 0.8rem; padding: 6px 12px; border-radius: 8px; font-weight: bold; background: rgba(255, 255, 255, 0.05); color: rgba(255, 255, 255, 0.6); min-width: 95px; text-align: center; white-space: nowrap; border: 1px solid rgba(255, 255, 255, 0.1); transition: all 0.25s ease;">Not start</span>
      <button class="secondary delete-btn" style="padding: 6px 12px; font-size: 0.85rem; margin-bottom: 0;" type="button">Delete</button>
    </div>
  `;
  row.querySelector('.delete-btn').addEventListener('click', () => {
    row.remove();
    updateImageGenButtonsState();
  });
  row.querySelector('.image-prompt-input').addEventListener('input', updateImageGenButtonsState);
  return row;
}

let promptsByRound = { 1: [] };
let statusesByRound = { 1: [] };
let refImagesByRound = { 1: ["", "", "", "", "", "", ""] };
let refImagesDirByRound = { 1: "" };
let refImageMediaIdsMap = {};

function getImageGenMaxRound() {
  const keys = Object.keys(promptsByRound).map(Number).filter(n => !isNaN(n));
  return keys.length > 0 ? Math.max(...keys) : 1;
}

function initImageGenRound(r) {
  if (!promptsByRound[r]) promptsByRound[r] = [];
  if (!statusesByRound[r]) statusesByRound[r] = [];
  if (!refImagesByRound[r]) refImagesByRound[r] = ["", "", "", "", "", "", ""];
  if (refImagesDirByRound[r] === undefined) refImagesDirByRound[r] = "";
}

let chatgptUrl = '';
let currentPromptRound = 1;
let shouldStopGeneration = false;

let countdownInterval = null;
let cooldownTimeLeft = 0;
let cooldownMaxTime = 60;
let cooldownStage = 'idle'; // 'first_wait', 'interval', 'idle'
let cooldownIntervalVal = 30;
let cooldownMaxChecks = 3;
let cooldownCheckCount = 0;

function startFrontendCooldown(firstWait, interval, maxChecks) {
  stopFrontendCooldown();
  
  cooldownTimeLeft = firstWait;
  cooldownMaxTime = firstWait;
  cooldownStage = 'first_wait';
  cooldownIntervalVal = interval;
  cooldownMaxChecks = maxChecks;
  cooldownCheckCount = 0;
  
  const tracker = document.getElementById('cooldownTracker');
  const rSpan = document.getElementById('cooldownRound');
  const tSpan = document.getElementById('cooldownTime');
  
  if (tracker) tracker.style.display = 'block';
  if (rSpan) rSpan.textContent = `First Time Waiting`;
  if (tSpan) tSpan.textContent = `${cooldownTimeLeft} วินาที`;
  
  countdownInterval = setInterval(() => {
    if (cooldownTimeLeft > 0) {
      cooldownTimeLeft--;
      if (tSpan) tSpan.textContent = `${cooldownTimeLeft} วินาที`;
    } else {
      if (cooldownStage === 'first_wait') {
        cooldownStage = 'interval';
        cooldownCheckCount = 1;
        cooldownTimeLeft = cooldownIntervalVal;
        if (rSpan) rSpan.textContent = `Interval (เช็ครอบที่ ${cooldownCheckCount}/${cooldownMaxChecks})`;
        if (tSpan) tSpan.textContent = `${cooldownTimeLeft} วินาที`;
      } else if (cooldownStage === 'interval') {
        if (cooldownCheckCount < cooldownMaxChecks) {
          cooldownCheckCount++;
          cooldownTimeLeft = cooldownIntervalVal;
          if (rSpan) rSpan.textContent = `Interval (เช็ครอบที่ ${cooldownCheckCount}/${cooldownMaxChecks})`;
          if (tSpan) tSpan.textContent = `${cooldownTimeLeft} วินาที`;
        } else {
          if (rSpan) rSpan.textContent = `Interval (เช็ครอบที่ ${cooldownCheckCount}/${cooldownMaxChecks} - เกินเวลา)`;
          stopFrontendCooldown();
        }
      }
    }
  }, 1000);
}

function stopFrontendCooldown() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  cooldownStage = 'idle';
  const tracker = document.getElementById('cooldownTracker');
  if (tracker) tracker.style.display = 'none';
}
let videoPrefixCombine = '';

function getDirectoryOfFile(filePath) {
  if (!filePath || typeof filePath !== 'string') return '';
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  if (idx !== -1) {
    return filePath.substring(0, idx);
  }
  return '';
}

let lastScannedImagesList = [];

function renderDropdownOptions() {
  const dropdown = document.getElementById('cfg_ref_image_dropdown');
  if (!dropdown) return;
  
  const dirInput = document.getElementById('cfg_ref_images_dir');
  const dirPath = dirInput ? dirInput.value.trim() : '';
  
  if (!dirPath) {
    dropdown.innerHTML = '<option value="">-- กรุณาระบุหรือเลือกโฟลเดอร์ --</option>';
    return;
  }
  
  if (!lastScannedImagesList || lastScannedImagesList.length === 0) {
    dropdown.innerHTML = '<option value="">-- ไม่พบไฟล์รูปภาพในโฟลเดอร์นี้ --</option>';
    return;
  }
  
  const currentRefs = (refImagesByRound[currentPromptRound] || []).filter(Boolean);
  const activeMode = localStorage.getItem('flowkit_ref_mode') || 'local';
  let availableImages = lastScannedImagesList.filter(img => !currentRefs.includes(img.path));
  if (activeMode === 'project') {
    availableImages = availableImages.filter(img => img.media_id);
  }
  
  if (availableImages.length === 0) {
    const noImagesMsg = activeMode === 'project'
      ? '-- ไม่พบรูปภาพที่มี Media ID ในโฟลเดอร์นี้ --'
      : '-- เลือกรูปครบทุกไฟล์ในโฟลเดอร์แล้ว --';
    dropdown.innerHTML = `<option value="">${noImagesMsg}</option>`;
    return;
  }
  
  let html = '<option value="">-- เลือกรูปภาพเพื่อเพิ่มเข้าลิสต์ (สูงสุด 7 รูป) --</option>';
  availableImages.forEach(img => {
    const label = img.media_id ? `${img.name} (มี Media ID)` : img.name;
    html += `<option value="${img.path.replace(/"/g, '&quot;')}">${label}</option>`;
  });
  dropdown.innerHTML = html;
}

async function scanDirectoryForImages(dirPath, isRenderingRound = false) {
  const dropdown = document.getElementById('cfg_ref_image_dropdown');
  if (!dropdown) return;
  
  if (!dirPath) {
    lastScannedImagesList = [];
    filterSelectedImagesByScanned();
    renderDropdownOptions();
    return;
  }
  
  try {
    const res = await jsonFetch(`/api/utils/list-images?dir_path=${encodeURIComponent(dirPath)}`);
    if (res && Array.isArray(res.images)) {
      lastScannedImagesList = res.images;
      res.images.forEach(img => {
        if (img.media_id) {
          refImageMediaIdsMap[img.path] = img.media_id;
        }
      });
    } else {
      lastScannedImagesList = [];
    }
    filterSelectedImagesByScanned();
    renderDropdownOptions();
  } catch (e) {
    dropdown.innerHTML = '<option value="">-- เกิดข้อผิดพลาดในการสแกนโฟลเดอร์ --</option>';
  }
}

function filterSelectedImagesByScanned() {
  const activeMode = localStorage.getItem('flowkit_ref_mode') || 'local';
  const currentRefs = refImagesByRound[currentPromptRound] || ["", "", "", "", "", "", ""];
  
  const validPaths = new Set();
  lastScannedImagesList.forEach(img => {
    if (activeMode === 'local' || (activeMode === 'project' && img.media_id)) {
      validPaths.add(img.path);
    }
  });

  let changed = false;
  const updatedRefs = currentRefs.map(path => {
    if (!path) return "";
    if (validPaths.has(path)) {
      return path;
    }
    changed = true;
    return "";
  });
  
  if (changed) {
    refImagesByRound[currentPromptRound] = updatedRefs;
    renderSelectedRefImagesList();
    saveImagePrompts(true);
  }
}

function renderSelectedRefImagesList() {
  const container = document.getElementById('selectedRefImagesContainer');
  const badge = document.getElementById('refImagesCountBadge');
  if (!container) return;
  
  const currentRefs = (refImagesByRound[currentPromptRound] || []).filter(Boolean);
  
  if (badge) {
    badge.textContent = `${currentRefs.length}/7 Images`;
  }
  
  if (currentRefs.length === 0) {
    container.innerHTML = '<div style="text-align: center; color: rgba(255,255,255,0.4); font-size: 0.85rem; padding: 10px;">No images selected for this round</div>';
    return;
  }
  
  container.innerHTML = '';
  currentRefs.forEach((path, index) => {
    const row = document.createElement('div');
    row.className = 'selected-ref-img-row';
    row.style = 'display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; gap: 10px; transition: background 0.2s; margin-bottom: 4px;';
    
    const pathStr = (typeof path === 'string') ? path : '';
    const filename = pathStr ? pathStr.substring(Math.max(pathStr.lastIndexOf('/'), pathStr.lastIndexOf('\\')) + 1) : '';
    
    const mediaId = refImageMediaIdsMap[pathStr];
    const mediaIdDisplay = mediaId ? `<div style="font-size: 0.75rem; color: #10b981; font-family: monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 250px;">Media ID: ${mediaId}</div>` : '';

    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px; overflow: hidden; flex: 1;">
        <span style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; background: #7f5cff; border-radius: 50%; font-size: 0.8rem; font-weight: bold; color: #fff;">${index + 1}</span>
        <img src="/api/utils/view-image?path=${encodeURIComponent(pathStr)}" style="width: 45px; height: 45px; object-fit: cover; border-radius: 6px; border: 1px solid rgba(255,255,255,0.15);" />
        <div style="display: flex; flex-direction: column; overflow: hidden; flex: 1;">
          <span style="font-size: 0.85rem; color: #f5f7ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500;" title="${pathStr}">${filename}</span>
          ${mediaIdDisplay}
        </div>
      </div>
      <button class="remove-btn" style="background: transparent; border: none; color: rgba(255,255,255,0.5); padding: 4px 8px; font-size: 1.1rem; line-height: 1; cursor: pointer; transition: color 0.2s; box-shadow: none;">×</button>
    `;
    
    const removeBtn = row.querySelector('.remove-btn');
    removeBtn.addEventListener('mouseover', () => removeBtn.style.color = '#f56565');
    removeBtn.addEventListener('mouseout', () => removeBtn.style.color = 'rgba(255,255,255,0.5)');
    removeBtn.addEventListener('click', () => {
      removeRefImage(index);
    });
    
    container.appendChild(row);
  });
}

function removeRefImage(index) {
  const currentRefs = (refImagesByRound[currentPromptRound] || []).filter(Boolean);
  currentRefs.splice(index, 1);
  // Pad to length of 7 with empty strings
  while (currentRefs.length < 7) {
    currentRefs.push("");
  }
  refImagesByRound[currentPromptRound] = currentRefs;
  renderSelectedRefImagesList();
  renderDropdownOptions();
  saveImagePrompts(true);
}

// Global function to update reference image preview (kept for compatibility)
function updatePreview(inputEl, previewId) {
  const previewEl = document.getElementById(previewId);
  if (!previewEl) return;
  const path = inputEl ? inputEl.value.trim() : '';
  if (path) {
    const lowerPath = path.toLowerCase();
    const validExtensions = [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tiff"];
    const isValidImg = validExtensions.some(ext => lowerPath.endsWith(ext));
    if (isValidImg) {
      previewEl.src = `/api/utils/view-image?path=${encodeURIComponent(path)}`;
      previewEl.style.display = 'block';
    } else {
      previewEl.style.display = 'none';
      previewEl.src = '';
    }
  } else {
    previewEl.style.display = 'none';
    previewEl.src = '';
  }
}

function commitCurrentRoundFromDOM() {
  const prompts = Array.from(document.querySelectorAll('.image-prompt-input')).map(x => x.value.trim()).filter(Boolean);
  const statuses = Array.from(document.querySelectorAll('#imagePromptList .prompt-row')).map(row => {
    const text = row.querySelector('.image-prompt-input').value.trim();
    const status = row.querySelector('.row-status').textContent.trim();
    return { text, status };
  }).filter(x => x.text !== '');
  
  promptsByRound[currentPromptRound] = prompts;
  statusesByRound[currentPromptRound] = statuses;

  // Save reference images folder path for current round
  const dirInput = document.getElementById('cfg_ref_images_dir');
  if (dirInput) {
    refImagesDirByRound[currentPromptRound] = dirInput.value.trim();
  }

  // Selected images list is already stored in refImagesByRound[currentPromptRound]
  if (!refImagesByRound[currentPromptRound]) {
    refImagesByRound[currentPromptRound] = ["", "", "", "", "", "", ""];
  }

  const chatgptUrlInput = document.getElementById('chatgptUrlInput');
  if (chatgptUrlInput) chatgptUrl = chatgptUrlInput.value.trim();
}

function renderRefImagesForRound(round) {
  const dirInput = document.getElementById('cfg_ref_images_dir');
  const projInput = document.getElementById('cfg_project_images_path');
  const activeMode = localStorage.getItem('flowkit_ref_mode') || 'local';

  if (activeMode === 'project') {
    const projPath = localStorage.getItem('flowkit_project_images_path') || '';
    if (dirInput) dirInput.value = projPath;
    if (projInput) projInput.value = projPath;
    refImagesDirByRound[round] = projPath;
    scanDirectoryForImages(projPath, true);
  } else {
    if (dirInput) dirInput.value = refImagesDirByRound[round] || '';
    scanDirectoryForImages(refImagesDirByRound[round] || '', true);
  }
  renderSelectedRefImagesList();
}

function renderImagePromptsForRound(round) {
  const list = document.getElementById('imagePromptList');
  list.innerHTML = '';
  const prompts = promptsByRound[round] || [];
  const savedStatuses = statusesByRound[round] || [];

  for (const p of prompts) {
    const row = imagePromptRowTemplate(p);
    const matched = savedStatuses.find(s => s.text === p);
    if (matched) {
      updateRowStatus(row, matched.status);
    }
    list.appendChild(row);
  }

  // Also load/render the reference images for this round
  renderRefImagesForRound(round);

  updateImageGenButtonsState();
}

async function loadImagePrompts() {
  try {
    await loadFlowKitProjects();
    const config = await jsonFetch('/api/config');
    const defaultData = await jsonFetch('/api/config/reference-image/default');

    let maxRoundConfig = 1;
    for (const key in config) {
      if (key.startsWith('image_prompts_')) {
        const match = key.match(/^image_prompts_(\d+)$/);
        if (match) {
          const r = parseInt(match[1]);
          if (!isNaN(r)) {
            const arr = config[key];
            if (Array.isArray(arr) && arr.length > 0 && r > maxRoundConfig) {
              maxRoundConfig = r;
            }
          }
        }
      }
    }
    promptsByRound = {};
    statusesByRound = {};
    refImagesByRound = {};
    refImagesDirByRound = {};
    
    for (let r = 1; r <= maxRoundConfig; r++) {
      initImageGenRound(r);
      const p_key = r === 1 ? 'image_prompts' : `image_prompts_${r}`;
      const s_key = r === 1 ? 'image_prompt_statuses' : `image_prompt_statuses_${r}`;
      
      promptsByRound[r] = (config[p_key] || []).map(x => x.trim()).filter(Boolean);
      statusesByRound[r] = config[s_key] || [];

      // Active checkbox is now controlled by localStorage, so we don't overwrite it here from config.

      // Load 7 reference images per round
      const refImgs = [];
      let detectedDir = '';
      for (let i = 1; i <= 7; i++) {
        const ref_key = `reference_image_round_${r}_${i}`;
        let val = config[ref_key];
        if (val === undefined || val === null) {
          val = '';
        }
        refImgs.push(val);
        if (val && !detectedDir) {
          detectedDir = getDirectoryOfFile(val);
        }
      }
      refImagesByRound[r] = refImgs;

      // Load folder path
      let folderVal = config[`reference_images_dir_round_${r}`];
      if (folderVal === undefined || folderVal === null) {
        folderVal = '';
      }
      refImagesDirByRound[r] = folderVal;
    }
    
    chatgptUrl = config.chatgpt_url || '';

    const chatgptUrlInput = document.getElementById('chatgptUrlInput');
    if (chatgptUrlInput) chatgptUrlInput.value = chatgptUrl;

    const chatgptChatModeSelect = document.getElementById('chatgptChatModeSelect');
    if (chatgptChatModeSelect) chatgptChatModeSelect.value = config.chatgpt_chat_mode || 'new';

    const checkIntervalInput = document.getElementById('checkIntervalInput');
    if (checkIntervalInput) checkIntervalInput.value = config.check_interval_seconds || 60;

    const firstTimeWaitingInput = document.getElementById('firstTimeWaitingInput');
    if (firstTimeWaitingInput) firstTimeWaitingInput.value = config.first_time_waiting || 60;

    const maxChecksInput = document.getElementById('maxChecksInput');
    if (maxChecksInput) maxChecksInput.value = config.max_checks || 3;

    // Load lakorn config values
    const lakornPathInput = document.getElementById('cfg_lakorn_path');
    if (lakornPathInput) lakornPathInput.value = config.lakorn_path || '';
    const lakornTonInput = document.getElementById('cfg_lakorn_ton');
    if (lakornTonInput) lakornTonInput.value = config.lakorn_ton || '';
    const lakornEpInput = document.getElementById('cfg_lakorn_ep');
    if (lakornEpInput) lakornEpInput.value = config.lakorn_ep || '';

    currentPromptRound = 1;
    renderImageGenTabs();
    
    document.querySelectorAll('.prompt-tab-btn').forEach(b => {
      const isRound1 = b.dataset.round === '1';
      b.classList.toggle('active', isRound1);
      b.style.background = isRound1 ? 'rgba(255,255,255,0.05)' : 'transparent';
      b.style.color = isRound1 ? '#fff' : 'rgba(255,255,255,0.6)';
      b.style.border = isRound1 ? '1px solid rgba(255,255,255,0.15)' : '1px solid rgba(255,255,255,0.1)';
      b.style.fontWeight = isRound1 ? 'bold' : 'normal';
    });
    
    renderImagePromptsForRound(1);
    updateTooltips();
    if (typeof updateImageGenTabIndicators === 'function') {
      updateImageGenTabIndicators();
    }
  } catch (e) {
    writeConsoleLine(`Failed to load prompts: ${e.message}`, 'error', 'imageConsole');
  }
}



async function setChatgptUrlDefault() {
  const urlInput = document.getElementById('chatgptUrlInput');
  const url = urlInput ? urlInput.value.trim() : '';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'chatgpt_url', value: url })
    });
    writeConsoleLine(`ChatGPT default URL saved: ${url || 'None'}`, 'success', 'imageConsole');
    alert(`Default ChatGPT Project/Chat URL set to: ${url || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default ChatGPT URL: ${e.message}`, 'error', 'imageConsole');
  }
}

async function setChatgptChatModeDefault() {
  const selectEl = document.getElementById('chatgptChatModeSelect');
  const val = selectEl ? selectEl.value : 'new';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'chatgpt_chat_mode', value: val })
    });
    writeConsoleLine(`ChatGPT chat mode default saved: ${val}`, 'success', 'imageConsole');
    alert(`Default ChatGPT Mode set to: ${val === 'new' ? 'New Chat' : 'Active Chat'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default ChatGPT Chat Mode: ${e.message}`, 'error', 'imageConsole');
  }
}

async function setCheckSettingsDefault() {
  const intervalInput = document.getElementById('checkIntervalInput');
  const firstTimeWaitingInput = document.getElementById('firstTimeWaitingInput');
  const maxChecksInput = document.getElementById('maxChecksInput');
  const interval = (intervalInput && intervalInput.value) ? parseInt(intervalInput.value, 10) || 60 : 60;
  const firstTimeWaiting = (firstTimeWaitingInput && firstTimeWaitingInput.value) ? parseInt(firstTimeWaitingInput.value, 10) || 60 : 60;
  const maxChecks = (maxChecksInput && maxChecksInput.value) ? parseInt(maxChecksInput.value, 10) || 3 : 3;
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'check_interval_seconds', value: interval })
    });
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'first_time_waiting', value: firstTimeWaiting })
    });
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'max_checks', value: maxChecks })
    });
    writeConsoleLine(`Check settings default saved: Interval=${interval}s, FirstTimeWaiting=${firstTimeWaiting}s, MaxChecks=${maxChecks}`, 'success', 'imageConsole');
    alert(`Default Check Settings set to: Interval=${interval}s, First Time Waiting=${firstTimeWaiting}s, Max Checks=${maxChecks}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default Check Settings: ${e.message}`, 'error', 'imageConsole');
  }
}

async function setFolderNameDefault() {
  const input = document.getElementById('cfg_folder_name');
  const val = input ? input.value.trim() : '';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'folder_name', value: val })
    });
    writeConsoleLine(`Folder name default saved: ${val || 'None'}`, 'success', 'ddcmConsole');
    alert(`Default Folder Name set to: ${val || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default Folder Name: ${e.message}`, 'error', 'ddcmConsole');
  }
}

async function setLocalPathDefault() {
  const input = document.getElementById('cfg_local_path');
  const val = input ? input.value.trim() : '';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'local_path', value: val })
    });
    writeConsoleLine(`Local path default saved: ${val || 'None'}`, 'success', 'ddcmConsole');
    alert(`Default Local Path set to: ${val || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default Local Path: ${e.message}`, 'error', 'ddcmConsole');
  }
}

async function setRemotePathDefault() {
  const input = document.getElementById('cfg_remote_path');
  const val = input ? input.value.trim() : '';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'remote_path', value: val })
    });
    writeConsoleLine(`Remote path default saved: ${val || 'None'}`, 'success', 'ddcmConsole');
    alert(`Default Remote Path set to: ${val || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default Remote Path: ${e.message}`, 'error', 'ddcmConsole');
  }
}



function updateVideoSetStatus(index, text, color, errorMsg = '') {
  const badge = document.getElementById(`videoSetStatus_${index}`);
  if (badge) {
    badge.textContent = text;
    badge.style.color = color;
  }
  const combineBadge = document.getElementById(`videoCombineSetStatus_${index}`);
  if (combineBadge) {
    combineBadge.textContent = text;
    combineBadge.style.color = color;
  }
  const tabBadge = document.getElementById(`videoTabBadge_${index}`);
  if (tabBadge) {
    tabBadge.textContent = text === 'Idle' ? '' : ` (${text})`;
    tabBadge.style.color = color;
  }
  const errorEl = document.getElementById(`videoSetError_${index}`);
  if (errorEl) {
    if (errorMsg) {
      errorEl.textContent = errorMsg;
      errorEl.style.display = 'block';
    } else {
      errorEl.textContent = '';
      errorEl.style.display = 'none';
    }
  }
}

function renderVideoHelperBatchRows() {
  // Deprecated: 20-tab manual layout was removed in favor of Combine UI
}

function parseFolderRanges(inputStr) {
  const folders = [];
  if (!inputStr) return folders;
  const parts = inputStr.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.includes('-')) {
      const rangeParts = trimmed.split('-');
      if (rangeParts.length === 2) {
        const start = parseInt(rangeParts[0].trim(), 10);
        const end = parseInt(rangeParts[1].trim(), 10);
        if (!isNaN(start) && !isNaN(end) && start <= end) {
          for (let k = start; k <= end; k++) {
            folders.push(String(k));
          }
        }
      }
    } else {
      const num = parseInt(trimmed, 10);
      if (!isNaN(num)) {
        folders.push(String(num));
      } else {
        folders.push(trimmed);
      }
    }
  }
  return [...new Set(folders)];
}

function createVideoCombineSetRow(value = '') {
  const row = document.createElement('div');
  row.className = 'video-combine-set-row';
  row.style.cssText = 'display: flex; align-items: flex-end; gap: 10px;';
  row.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 5px; flex: 1 1 auto;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
        <label class="video-combine-set-label" style="font-size: 0.8rem; color: rgba(255,255,255,0.7);">Set</label>
        <span class="status-badge video-combine-set-status" style="font-size: 0.75rem; color: rgba(255,255,255,0.5);">Idle</span>
      </div>
      <input type="text" class="video-combine-set-input" placeholder="e.g. 4-6 or 8,9,10" value="${value.replace(/"/g, '&quot;')}" style="margin-bottom: 0;" />
    </div>
    <button type="button" class="secondary video-combine-set-remove" style="padding: 8px 12px; font-size: 0.8rem; margin-bottom: 0; border-radius: 10px; white-space: nowrap;">Remove</button>
  `;

  row.querySelector('.video-combine-set-remove').addEventListener('click', () => {
    row.remove();
    refreshVideoCombineSetLabels();
  });

  const inputEl = row.querySelector('.video-combine-set-input');
  if (inputEl) {
    inputEl.addEventListener('input', updateTooltips);
    inputEl.addEventListener('change', updateTooltips);
  }

  return row;
}

function refreshVideoCombineSetLabels() {
  document.querySelectorAll('#videoCombineSetRows .video-combine-set-row').forEach((row, index) => {
    const label = row.querySelector('.video-combine-set-label');
    const status = row.querySelector('.video-combine-set-status');
    if (label) {
      label.textContent = `Set ${index + 1}`;
    }
    if (status) {
      status.id = `videoCombineSetStatus_combine_${index + 1}`;
    }
  });
  updateTooltips();
}

function collectVideoCombineBatchSets() {
  const sets = [];

  document.querySelectorAll('#videoCombineSetRows .video-combine-set-input').forEach((input) => {
    const parsed = parseFolderRanges(input.value.trim());
    if (parsed.length > 0) {
      sets.push(parsed);
    }
  });

  return sets;
}

function updateCombineBatchUI() {
  const batchModeCheckbox = document.getElementById('videoCombineBatchMode');
  const isBatch = batchModeCheckbox ? batchModeCheckbox.checked : false;
  
  const subFoldersGroup = document.getElementById('videoCombineSubFoldersGroup');
  if (subFoldersGroup) {
    subFoldersGroup.classList.toggle('hidden', !isBatch);
  }
  
  const folderLabel = document.getElementById('viewChannelFolderLabel');
  const folderDesc = document.getElementById('viewChannelFolderDesc');
  if (folderLabel) {
    folderLabel.textContent = isBatch 
      ? "โฟลเดอร์หลัก (Main Video Folder)" 
      : "โฟลเดอร์ที่ต้องการรวมวิดีโอ (Target Video Folder)";
  }
  if (folderDesc) {
    folderDesc.textContent = isBatch 
      ? "เลือกโฟลเดอร์หลักที่มีโฟลเดอร์ย่อยอยู่ข้างใน" 
      : "เลือกโฟลเดอร์ที่มีวิดีโอที่ต้องการรวมกัน";
  }
  
  updateTooltips();
}

function toggleVideoCombineBatchUI(isCombine) {
  const batchGroup = document.getElementById('videoCombineBatchGroup');
  const coverGroup = document.getElementById('videoHelperCoverFoldersGroup');
  const presetsGroup = document.getElementById('videoPresetsGroup');
  const viewChannelGroup = document.getElementById('viewChannelGroup');
  const outputPathGroup = document.getElementById('videoOutputPathGroup');
  const targetFolderGroup = document.getElementById('videoTargetFolderGroup');
  const subFoldersGroup = document.getElementById('videoCombineSubFoldersGroup');
  
  if (coverGroup) {
    coverGroup.classList.toggle('hidden', isCombine);
  }
  if (outputPathGroup) {
    outputPathGroup.classList.toggle('hidden', isCombine);
  }
  if (targetFolderGroup) {
    targetFolderGroup.classList.toggle('hidden', !isCombine);
  }
  if (presetsGroup) {
    presetsGroup.classList.toggle('hidden', !isCombine);
  }
  if (viewChannelGroup) {
    viewChannelGroup.classList.toggle('hidden', !isCombine);
  }

  // Always hide batch group since batch mode of normal combine is removed
  if (batchGroup) {
    batchGroup.classList.add('hidden');
  }
  
  if (subFoldersGroup) {
    if (!isCombine) {
      subFoldersGroup.classList.add('hidden');
    } else {
      const batchModeCheckbox = document.getElementById('videoCombineBatchMode');
      const isBatch = batchModeCheckbox ? batchModeCheckbox.checked : false;
      subFoldersGroup.classList.toggle('hidden', !isBatch);
    }
  }
}

function syncDurationFields(count) {
  const container = document.getElementById('viewDurationsContainer');
  if (!container) return;
  
  count = Math.max(1, count);
  const currentCount = container.children.length;
  
  if (currentCount < count) {
    for (let i = currentCount + 1; i <= count; i++) {
      const div = document.createElement('div');
      div.id = `viewDurDiv_${i}`;
      div.style.cssText = "display: flex; flex-direction: column; gap: 6px; padding: 10px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px;";
      
      let transitionHtml = '';
      if (i > 1) {
        transitionHtml = `
          <div style="margin-top: 4px; display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 0.72rem; color: rgba(255,255,255,0.5); font-weight: 500;">รอยต่อ (Transition)</label>
            <select id="viewTrans${i}" style="width: 100%; padding: 6px; font-size: 0.8rem; border-radius: 6px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.15); color: #fff; margin-bottom: 0;">
              <option value="cut">ไม่มี (Cut)</option>
              <option value="fade">เฟด (Fade)</option>
            </select>
          </div>
          <div id="viewFadeDurDiv_${i}" style="display: none; flex-direction: column; gap: 4px;">
            <label style="font-size: 0.72rem; color: rgba(255,255,255,0.5); font-weight: 500;">เวลาเฟด (วิ)</label>
            <input id="viewFadeDur${i}" type="number" step="0.1" min="0.1" value="1.0" style="width: 100%; padding: 6px; font-size: 0.8rem; border-radius: 6px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.15); color: #fff; margin-bottom: 0;" />
          </div>
        `;
      }
      
      div.innerHTML = `
        <label style="font-size: 0.78rem; color: #8da6ff; font-weight: 600;">วิดีโอที่ ${i}</label>
        <input id="viewDur${i}" type="number" step="0.01" min="0" placeholder="วินาที" style="width: 100%; padding: 8px; font-size: 0.85rem; border-radius: 6px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.15); color: #fff; margin-bottom: 0;" />
        ${transitionHtml}
      `;
      container.appendChild(div);
      
      const durInput = div.querySelector(`#viewDur${i}`);
      if (durInput) {
        durInput.addEventListener('input', () => { updateTooltips(); updateDurationsSum(); });
        durInput.addEventListener('change', () => { updateTooltips(); updateDurationsSum(); });
      }
      
      if (i > 1) {
        const transSelect = div.querySelector(`#viewTrans${i}`);
        const fadeDiv = div.querySelector(`#viewFadeDurDiv_${i}`);
        const fadeInput = div.querySelector(`#viewFadeDur${i}`);
        if (transSelect && fadeDiv) {
          transSelect.addEventListener('change', () => {
            const isFade = transSelect.value === 'fade';
            fadeDiv.style.display = isFade ? 'flex' : 'none';
            updateTooltips();
            updateDurationsSum();
          });
        }
        if (fadeInput) {
          fadeInput.addEventListener('input', () => { updateTooltips(); updateDurationsSum(); });
          fadeInput.addEventListener('change', () => { updateTooltips(); updateDurationsSum(); });
        }
      }
    }
  } else if (currentCount > count) {
    for (let i = currentCount; i > count; i--) {
      const el = document.getElementById(`viewDurDiv_${i}`);
      if (el) el.remove();
    }
  }
  
  updateDurationsSum();
  updateTooltips();
}

let globalVideoPresets = {};

function loadVideoPresets(presets) {
  globalVideoPresets = presets || {};
  renderVideoPresetsSelect();
}

function renderVideoPresetsSelect(selectedKey = '') {
  const select = document.getElementById('videoPresetSelect');
  if (!select) return;
  
  select.innerHTML = '<option value="">-- เลือก Preset หรือตั้งค่าเอง --</option>';
  
  Object.keys(globalVideoPresets).forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = key;
    select.appendChild(opt);
  });
  
  if (selectedKey) {
    select.value = selectedKey;
  }
}

function applyVideoPreset(presetName) {
  if (!presetName || !globalVideoPresets[presetName]) {
    const useBGMCheckbox = document.getElementById('viewChannelUseBGM');
    if (useBGMCheckbox) {
      useBGMCheckbox.checked = true;
      const bgmGroup = document.getElementById('videoBGMInputsGroup');
      if (bgmGroup) bgmGroup.classList.remove('hidden');
    }
    const vChanFolder = document.getElementById('viewChannelFolderText');
    if (vChanFolder) vChanFolder.value = '';
    
    const vChanAudio = document.getElementById('viewChannelAudioPath');
    if (vChanAudio) vChanAudio.value = '';
    
    const vChanAudioBoost = document.getElementById('viewChannelAudioBoost');
    if (vChanAudioBoost) vChanAudioBoost.value = '';
    
    const vChanVideoAudioBoost = document.getElementById('viewChannelVideoAudioBoost');
    if (vChanVideoAudioBoost) vChanVideoAudioBoost.value = '';
    
    const vChanContrast = document.getElementById('viewChannelContrast');
    if (vChanContrast) vChanContrast.value = '';
    
    const vChanSaturation = document.getElementById('viewChannelSaturation');
    if (vChanSaturation) vChanSaturation.value = '';
    
    const vChanBrightness = document.getElementById('viewChannelBrightness');
    if (vChanBrightness) vChanBrightness.value = '';
    
    const vChanGamma = document.getElementById('viewChannelGamma');
    if (vChanGamma) vChanGamma.value = '';
    
    const vChanUnsharp = document.getElementById('viewChannelUnsharp');
    if (vChanUnsharp) vChanUnsharp.value = '';

    const videoCombineBatchMode = document.getElementById('videoCombineBatchMode');
    if (videoCombineBatchMode) {
      videoCombineBatchMode.checked = false;
    }
    const videoCombineSubFoldersText = document.getElementById('videoCombineSubFoldersText');
    if (videoCombineSubFoldersText) {
      videoCombineSubFoldersText.value = '';
    }
    const vChanSpeed = document.getElementById('videoSpeedText');
    if (vChanSpeed) {
      vChanSpeed.value = '1.0';
    }
    const vWatermarkText = document.getElementById('videoWatermarkText');
    if (vWatermarkText) vWatermarkText.value = '';
    const vWatermarkFont = document.getElementById('videoWatermarkFont');
    if (vWatermarkFont) vWatermarkFont.value = 'arial';
    const vWatermarkPos = document.getElementById('videoWatermarkPosition');
    if (vWatermarkPos) vWatermarkPos.value = 'bottom-right';
    const vWatermarkOpacity = document.getElementById('videoWatermarkOpacity');
    if (vWatermarkOpacity) vWatermarkOpacity.value = '0.5';
    const vWatermarkFontSize = document.getElementById('videoWatermarkFontSize');
    if (vWatermarkFontSize) vWatermarkFontSize.value = '72';
    const vWatermarkColor = document.getElementById('videoWatermarkColor');
    if (vWatermarkColor) vWatermarkColor.value = '#ffffff';
    const vWatermarkColorHex = document.getElementById('videoWatermarkColorHex');
    if (vWatermarkColorHex) vWatermarkColorHex.value = '#ffffff';
    const vWatermarkBorderWidth = document.getElementById('videoWatermarkBorderWidth');
    if (vWatermarkBorderWidth) vWatermarkBorderWidth.value = '0';
    updateCombineBatchUI();

    syncDurationFields(5);
    for (let i = 1; i <= 5; i++) {
      const d = document.getElementById(`viewDur${i}`);
      if (d) d.value = '';
      if (i > 1) {
        const transSelect = document.getElementById(`viewTrans${i}`);
        if (transSelect) {
          transSelect.value = 'cut';
          transSelect.dispatchEvent(new Event('change'));
        }
        const fadeInput = document.getElementById(`viewFadeDur${i}`);
        if (fadeInput) fadeInput.value = '1.0';
      }
    }
    updateDurationsSum();
    updateTooltips();
    return;
  }
  const preset = globalVideoPresets[presetName];
  
  const useBGMCheckbox = document.getElementById('viewChannelUseBGM');
  if (useBGMCheckbox) {
    useBGMCheckbox.checked = preset.use_bgm !== false;
    const bgmGroup = document.getElementById('videoBGMInputsGroup');
    if (bgmGroup) {
      bgmGroup.classList.toggle('hidden', !useBGMCheckbox.checked);
    }
  }

  const vChanFolder = document.getElementById('viewChannelFolderText');
  if (vChanFolder && preset.target_folder !== undefined) vChanFolder.value = preset.target_folder;
  
  const vChanAudio = document.getElementById('viewChannelAudioPath');
  if (vChanAudio && preset.audio_path !== undefined) vChanAudio.value = preset.audio_path;
  
  const vChanAudioBoost = document.getElementById('viewChannelAudioBoost');
  if (vChanAudioBoost && preset.audio_boost !== undefined) vChanAudioBoost.value = preset.audio_boost;
  
  const vChanVideoAudioBoost = document.getElementById('viewChannelVideoAudioBoost');
  if (vChanVideoAudioBoost && preset.video_audio_boost !== undefined) vChanVideoAudioBoost.value = preset.video_audio_boost;
  
  const vChanContrast = document.getElementById('viewChannelContrast');
  if (vChanContrast && preset.contrast !== undefined) vChanContrast.value = preset.contrast;
  
  const vChanSaturation = document.getElementById('viewChannelSaturation');
  if (vChanSaturation && preset.saturation !== undefined) vChanSaturation.value = preset.saturation;
  
  const vChanBrightness = document.getElementById('viewChannelBrightness');
  if (vChanBrightness && preset.brightness !== undefined) vChanBrightness.value = preset.brightness;
  
  const vChanGamma = document.getElementById('viewChannelGamma');
  if (vChanGamma && preset.gamma !== undefined) vChanGamma.value = preset.gamma;
  
  const vChanUnsharp = document.getElementById('viewChannelUnsharp');
  if (vChanUnsharp && preset.unsharp !== undefined) vChanUnsharp.value = preset.unsharp;
  
  const vChanSpeedVal = document.getElementById('videoSpeedText');
  if (vChanSpeedVal && preset.video_speed !== undefined) vChanSpeedVal.value = preset.video_speed;
  
  if (preset.durations && Array.isArray(preset.durations)) {
    syncDurationFields(preset.durations.length);
    preset.durations.forEach((val, idx) => {
      const d = document.getElementById(`viewDur${idx + 1}`);
      if (d) d.value = (val !== null && val !== undefined) ? val : '';
      
      const i = idx + 1;
      if (i > 1) {
        const transSelect = document.getElementById(`viewTrans${i}`);
        if (transSelect && preset.transitions && preset.transitions[idx] !== undefined) {
          transSelect.value = preset.transitions[idx];
          transSelect.dispatchEvent(new Event('change'));
        }
        const fadeInput = document.getElementById(`viewFadeDur${i}`);
        if (fadeInput && preset.fade_durations && preset.fade_durations[idx] !== undefined) {
          fadeInput.value = (preset.fade_durations[idx] !== null && preset.fade_durations[idx] !== undefined) ? preset.fade_durations[idx] : '1.0';
        }
      }
    });
  }
  
  const videoCombineBatchMode = document.getElementById('videoCombineBatchMode');
  if (videoCombineBatchMode) {
    videoCombineBatchMode.checked = !!preset.combine_batch_mode;
  }
  const videoCombineSubFoldersText = document.getElementById('videoCombineSubFoldersText');
  if (videoCombineSubFoldersText) {
    videoCombineSubFoldersText.value = preset.combine_sub_folders || '';
  }
  updateCombineBatchUI();

  // Load watermark from preset if present
  const vWatermarkText = document.getElementById('videoWatermarkText');
  if (vWatermarkText) vWatermarkText.value = preset.watermark_text !== undefined ? preset.watermark_text : '';
  const vWatermarkFont = document.getElementById('videoWatermarkFont');
  if (vWatermarkFont) vWatermarkFont.value = preset.watermark_font !== undefined ? preset.watermark_font : 'arial';
  const vWatermarkPos = document.getElementById('videoWatermarkPosition');
  if (vWatermarkPos) vWatermarkPos.value = preset.watermark_position !== undefined ? preset.watermark_position : 'bottom-right';
  const vWatermarkOpacity = document.getElementById('videoWatermarkOpacity');
  if (vWatermarkOpacity) vWatermarkOpacity.value = preset.watermark_opacity !== undefined ? preset.watermark_opacity : '0.5';
  const vWatermarkFontSize = document.getElementById('videoWatermarkFontSize');
  if (vWatermarkFontSize) vWatermarkFontSize.value = preset.watermark_font_size !== undefined ? preset.watermark_font_size : '72';
  const vWatermarkColor = document.getElementById('videoWatermarkColor');
  if (vWatermarkColor) vWatermarkColor.value = preset.watermark_color !== undefined ? preset.watermark_color : '#ffffff';
  const vWatermarkColorHex = document.getElementById('videoWatermarkColorHex');
  if (vWatermarkColorHex) vWatermarkColorHex.value = preset.watermark_color !== undefined ? preset.watermark_color : '#ffffff';
  const vWatermarkBorderWidth = document.getElementById('videoWatermarkBorderWidth');
  if (vWatermarkBorderWidth) vWatermarkBorderWidth.value = preset.watermark_border_width !== undefined ? preset.watermark_border_width : '0';

  updateDurationsSum();
  updateTooltips();
}

let globalFlowVideoPresets = {};
let globalFlowPoPresets = {};
window.isApplyingFlowVideoPreset = false;
window.isApplyingFlowPoPreset = false;

function loadFlowVideoPresets(presets) {
  globalFlowVideoPresets = presets || {};
  const lastPreset = localStorage.getItem('flowVideoLastPreset') || '';
  renderFlowVideoPresetsSelect(lastPreset);
}

function renderFlowVideoPresetsSelect(selectedKey = '') {
  const select = document.getElementById('flowVideoPresetSelect');
  if (!select) return;
  
  select.innerHTML = '<option value="">-- เลือก Preset หรือตั้งค่าเอง --</option>';
  
  Object.keys(globalFlowVideoPresets).forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = key;
    select.appendChild(opt);
  });
  
  if (selectedKey && globalFlowVideoPresets.hasOwnProperty(selectedKey)) {
    select.value = selectedKey;
  }
}

function clearFlowVideoPresetSelect() {
  if (window.isApplyingFlowVideoPreset) return;
  const select = document.getElementById('flowVideoPresetSelect');
  if (select) {
    select.value = '';
  }
  localStorage.removeItem('flowVideoLastPreset');
}

function clearFlowPoPresetSelect() {
  if (window.isApplyingFlowPoPreset) return;
  const select = document.getElementById('flowPoPresetSelect');
  if (select) {
    select.value = '';
  }
  localStorage.removeItem('flowPoLastPreset');
}

function applyFlowVideoPreset(presetName) {
  window.isApplyingFlowVideoPreset = true;
  try {
    if (!presetName || !globalFlowVideoPresets[presetName]) {
      const proj = document.getElementById('cfg_flow_project_dropdown');
      if (proj) proj.selectedIndex = 0;
      const model = document.getElementById('cfg_flow_video_model');
      if (model) {
        model.value = '';
        delete model.dataset.pendingValue;
      }
      const orientation = document.getElementById('cfg_flow_orientation');
      if (orientation) orientation.value = 'VERTICAL';
      const outputCount = document.getElementById('cfg_flow_output_count');
      if (outputCount) outputCount.value = '1';
      const upscale = document.getElementById('cfg_flow_upscale_auto');
      if (upscale) upscale.value = 'NONE';
      return;
    }
    
    const preset = globalFlowVideoPresets[presetName];
    
    const proj = document.getElementById('cfg_flow_project_dropdown');
    if (proj && preset.project_id !== undefined) {
      proj.value = preset.project_id;
      proj.dispatchEvent(new Event('change'));
    }
    
    const model = document.getElementById('cfg_flow_video_model');
    if (model && preset.video_model !== undefined) {
      model.dataset.pendingValue = preset.video_model;
      model.value = preset.video_model;
    }
    
    const orientation = document.getElementById('cfg_flow_orientation');
    if (orientation && preset.orientation !== undefined) orientation.value = preset.orientation;
    
    const outputCount = document.getElementById('cfg_flow_output_count');
    if (outputCount && preset.output_count !== undefined) outputCount.value = preset.output_count;
    
    const upscale = document.getElementById('cfg_flow_upscale_auto');
    if (upscale && preset.upscale_resolution !== undefined) upscale.value = preset.upscale_resolution;
    
    const lakornPath = document.getElementById('cfg_flow_lakorn_path');
    if (lakornPath && preset.lakorn_path !== undefined) {
      lakornPath.value = preset.lakorn_path;
      lakornPath.dispatchEvent(new Event('input'));
    }
    
    const lakornTon = document.getElementById('cfg_flow_lakorn_ton');
    if (lakornTon && preset.lakorn_ton !== undefined) {
      lakornTon.value = preset.lakorn_ton;
      lakornTon.dispatchEvent(new Event('input'));
    }
    
    const lakornEp = document.getElementById('cfg_flow_lakorn_ep');
    if (lakornEp && preset.lakorn_ep !== undefined) {
      lakornEp.value = preset.lakorn_ep;
      lakornEp.dispatchEvent(new Event('input'));
    }
    
    updateTooltips();
  } finally {
    window.isApplyingFlowVideoPreset = false;
  }
}

async function saveFlowVideoPreset() {
  const select = document.getElementById('flowVideoPresetSelect');
  const currentKey = select ? select.value : '';
  const presetName = prompt('ระบุชื่อ Preset หรือระบุชื่อเดิมเพื่อบันทึกทับ:', currentKey || '');
  if (!presetName) return;
  const cleanName = presetName.trim();
  if (!cleanName) return;
  
  const preset = {
    project_id: document.getElementById('cfg_flow_project_dropdown')?.value || '',
    video_model: document.getElementById('cfg_flow_video_model')?.value || document.getElementById('cfg_flow_video_model')?.dataset.pendingValue || '',
    orientation: document.getElementById('cfg_flow_orientation')?.value || 'VERTICAL',
    output_count: parseInt(document.getElementById('cfg_flow_output_count')?.value || '1', 10),
    upscale_resolution: document.getElementById('cfg_flow_upscale_auto')?.value || 'NONE',
    lakorn_path: document.getElementById('cfg_flow_lakorn_path')?.value || '',
    lakorn_ton: document.getElementById('cfg_flow_lakorn_ton')?.value || '',
    lakorn_ep: document.getElementById('cfg_flow_lakorn_ep')?.value || ''
  };
  
  globalFlowVideoPresets[cleanName] = preset;
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'flow_video_presets', value: globalFlowVideoPresets })
    });
    localStorage.setItem('flowVideoLastPreset', cleanName);
    renderFlowVideoPresetsSelect(cleanName);
    applyFlowVideoPreset(cleanName);
    alert(`บันทึก Preset "${cleanName}" สำเร็จ`);
  } catch (e) {
    alert(`เกิดข้อผิดพลาดในการบันทึก: ${e.message}`);
  }
}

async function deleteFlowVideoPreset() {
  const select = document.getElementById('flowVideoPresetSelect');
  const selectedKey = select ? select.value : '';
  if (!selectedKey) {
    alert('กรุณาเลือก Preset ที่ต้องการลบก่อน');
    return;
  }
  
  if (!confirm(`คุณต้องการลบ Preset "${selectedKey}" ใช่หรือไม่?`)) return;
  
  delete globalFlowVideoPresets[selectedKey];
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'flow_video_presets', value: globalFlowVideoPresets })
    });
    if (localStorage.getItem('flowVideoLastPreset') === selectedKey) {
      localStorage.removeItem('flowVideoLastPreset');
    }
    renderFlowVideoPresetsSelect();
    applyFlowVideoPreset('');
    alert(`ลบ Preset "${selectedKey}" สำเร็จ`);
  } catch (e) {
    alert(`เกิดข้อผิดพลาดในการลบ: ${e.message}`);
  }
}

// Prompt-Only Mode presets
function loadFlowPoPresets(presets) {
  globalFlowPoPresets = presets || {};
  const lastPreset = localStorage.getItem('flowPoLastPreset') || '';
  renderFlowPoPresetsSelect(lastPreset);
}

function renderFlowPoPresetsSelect(selectedKey = '') {
  const select = document.getElementById('flowPoPresetSelect');
  if (!select) return;
  
  select.innerHTML = '<option value="">-- เลือก Preset หรือตั้งค่าเอง --</option>';
  
  Object.keys(globalFlowPoPresets).forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = key;
    select.appendChild(opt);
  });
  
  if (selectedKey) {
    select.value = selectedKey;
  }
}

function applyFlowPoPreset(presetName) {
  window.isApplyingFlowPoPreset = true;
  try {
    if (!presetName || !globalFlowPoPresets[presetName]) {
      const proj = document.getElementById('cfg_flow_po_project_dropdown');
      if (proj) proj.selectedIndex = 0;
      const promptsPath = document.getElementById('cfg_flow_po_prompts_path');
      if (promptsPath) promptsPath.value = '';
      const model = document.getElementById('cfg_flow_po_video_model');
      if (model) {
        model.value = '';
        delete model.dataset.pendingValue;
      }
      const orientation = document.getElementById('cfg_flow_po_orientation');
      if (orientation) orientation.value = 'VERTICAL';
      const outputCount = document.getElementById('cfg_flow_po_output_count');
      if (outputCount) outputCount.value = '1';
      const upscale = document.getElementById('cfg_flow_po_upscale_auto');
      if (upscale) upscale.value = 'NONE';
      const delayMin = document.getElementById('cfg_flow_po_worker_delay_min');
      if (delayMin) delayMin.value = '10.0';
      const delayMax = document.getElementById('cfg_flow_po_worker_delay_max');
      if (delayMax) delayMax.value = '20.0';
      return;
    }
    
    const preset = globalFlowPoPresets[presetName];
    
    const proj = document.getElementById('cfg_flow_po_project_dropdown');
    if (proj && preset.project_id !== undefined) {
      proj.value = preset.project_id;
      proj.dispatchEvent(new Event('change'));
    }
    
    const promptsPath = document.getElementById('cfg_flow_po_prompts_path');
    if (promptsPath && preset.prompts_path !== undefined) promptsPath.value = preset.prompts_path;
    
    const model = document.getElementById('cfg_flow_po_video_model');
    if (model && preset.video_model !== undefined) {
      model.dataset.pendingValue = preset.video_model;
      model.value = preset.video_model;
    }
    
    const orientation = document.getElementById('cfg_flow_po_orientation');
    if (orientation && preset.orientation !== undefined) orientation.value = preset.orientation;
    
    const outputCount = document.getElementById('cfg_flow_po_output_count');
    if (outputCount && preset.output_count !== undefined) outputCount.value = preset.output_count;
    
    const upscale = document.getElementById('cfg_flow_po_upscale_auto');
    if (upscale && preset.upscale_resolution !== undefined) upscale.value = preset.upscale_resolution;

    const delayMin = document.getElementById('cfg_flow_po_worker_delay_min');
    if (delayMin && preset.worker_delay_min !== undefined) delayMin.value = preset.worker_delay_min;
    const delayMax = document.getElementById('cfg_flow_po_worker_delay_max');
    if (delayMax && preset.worker_delay_max !== undefined) delayMax.value = preset.worker_delay_max;
    
    updateTooltips();
  } finally {
    window.isApplyingFlowPoPreset = false;
  }
}

async function saveFlowPoPreset() {
  const select = document.getElementById('flowPoPresetSelect');
  const currentKey = select ? select.value : '';
  const presetName = prompt('ระบุชื่อ Preset หรือระบุชื่อเดิมเพื่อบันทึกทับ:', currentKey || '');
  if (!presetName) return;
  const cleanName = presetName.trim();
  if (!cleanName) return;
  
  const preset = {
    project_id: document.getElementById('cfg_flow_po_project_dropdown')?.value || '',
    prompts_path: document.getElementById('cfg_flow_po_prompts_path')?.value || '',
    video_model: document.getElementById('cfg_flow_po_video_model')?.value || document.getElementById('cfg_flow_po_video_model')?.dataset.pendingValue || '',
    orientation: document.getElementById('cfg_flow_po_orientation')?.value || 'VERTICAL',
    output_count: parseInt(document.getElementById('cfg_flow_po_output_count')?.value || '1', 10),
    upscale_resolution: document.getElementById('cfg_flow_po_upscale_auto')?.value || 'NONE',
    worker_delay_min: parseFloat(document.getElementById('cfg_flow_po_worker_delay_min')?.value) || 10.0,
    worker_delay_max: parseFloat(document.getElementById('cfg_flow_po_worker_delay_max')?.value) || 20.0
  };
  
  globalFlowPoPresets[cleanName] = preset;
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'flow_po_presets', value: globalFlowPoPresets })
    });
    localStorage.setItem('flowPoLastPreset', cleanName);
    renderFlowPoPresetsSelect(cleanName);
    applyFlowPoPreset(cleanName);
    alert(`บันทึก Preset "${cleanName}" สำเร็จ`);
  } catch (e) {
    alert(`เกิดข้อผิดพลาดในการบันทึก: ${e.message}`);
  }
}

async function deleteFlowPoPreset() {
  const select = document.getElementById('flowPoPresetSelect');
  const selectedKey = select ? select.value : '';
  if (!selectedKey) {
    alert('กรุณาเลือก Preset ที่ต้องการลบก่อน');
    return;
  }
  
  if (!confirm(`คุณต้องการลบ Preset "${selectedKey}" ใช่หรือไม่?`)) return;
  
  delete globalFlowPoPresets[selectedKey];
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'flow_po_presets', value: globalFlowPoPresets })
    });
    renderFlowPoPresetsSelect();
    alert(`ลบ Preset "${selectedKey}" สำเร็จ`);
  } catch (e) {
    alert(`เกิดข้อผิดพลาดในการลบ: ${e.message}`);
  }
}

async function saveVideoPreset() {
  const select = document.getElementById('videoPresetSelect');
  const currentKey = select ? select.value : '';
  const presetName = prompt('ระบุชื่อ Preset หรือระบุชื่อเดิมเพื่อบันทึกทับ:', currentKey || '');
  if (!presetName) return;
  const cleanName = presetName.trim();
  if (!cleanName) return;
  
  const durations = [];
  const transitions = [];
  const fadeDurations = [];
  const container = document.getElementById('viewDurationsContainer');
  if (container) {
    const children = container.children;
    for (let i = 1; i <= children.length; i++) {
      const durInput = document.getElementById(`viewDur${i}`);
      durations.push((durInput && durInput.value !== '') ? parseFloat(durInput.value) : null);
      
      if (i === 1) {
        transitions.push('cut');
        fadeDurations.push(0);
      } else {
        const transSelect = document.getElementById(`viewTrans${i}`);
        transitions.push(transSelect ? transSelect.value : 'cut');
        const fadeInput = document.getElementById(`viewFadeDur${i}`);
        fadeDurations.push((fadeInput && fadeInput.value !== '') ? parseFloat(fadeInput.value) : null);
      }
    }
  }
  
  const preset = {
    use_bgm: document.getElementById('viewChannelUseBGM')?.checked !== false,
    target_folder: document.getElementById('viewChannelFolderText')?.value || '',
    combine_batch_mode: document.getElementById('videoCombineBatchMode')?.checked || false,
    combine_sub_folders: document.getElementById('videoCombineSubFoldersText')?.value || '',
    audio_path: document.getElementById('viewChannelAudioPath')?.value || '',
    audio_boost: document.getElementById('viewChannelAudioBoost')?.value || '',
    video_audio_boost: document.getElementById('viewChannelVideoAudioBoost')?.value || '',
    contrast: document.getElementById('viewChannelContrast')?.value || '',
    saturation: document.getElementById('viewChannelSaturation')?.value || '',
    brightness: document.getElementById('viewChannelBrightness')?.value || '',
    gamma: document.getElementById('viewChannelGamma')?.value || '',
    unsharp: document.getElementById('viewChannelUnsharp')?.value || '',
    video_speed: document.getElementById('videoSpeedText')?.value || '1.0',
    durations: durations,
    transitions: transitions,
    fade_durations: fadeDurations,
    watermark_text: document.getElementById('videoWatermarkText')?.value || '',
    watermark_font: document.getElementById('videoWatermarkFont')?.value || 'arial',
    watermark_position: document.getElementById('videoWatermarkPosition')?.value || 'bottom-right',
    watermark_opacity: document.getElementById('videoWatermarkOpacity')?.value || '0.5',
    watermark_font_size: document.getElementById('videoWatermarkFontSize')?.value || '72',
    watermark_color: document.getElementById('videoWatermarkColorHex')?.value || '#ffffff',
    watermark_border_width: document.getElementById('videoWatermarkBorderWidth')?.value || '0'
  };
  
  globalVideoPresets[cleanName] = preset;
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'video_presets', value: globalVideoPresets })
    });
    writeConsoleLine(`Preset "${cleanName}" saved successfully`, 'success', 'videoConsole');
    renderVideoPresetsSelect(cleanName);
    alert(`บันทึก Preset "${cleanName}" สำเร็จ`);
  } catch (e) {
    writeConsoleLine(`Failed to save preset: ${e.message}`, 'error', 'videoConsole');
  }
}

async function deleteVideoPreset() {
  const select = document.getElementById('videoPresetSelect');
  const selectedKey = select ? select.value : '';
  if (!selectedKey) {
    alert('กรุณาเลือก Preset ที่ต้องการลบก่อน');
    return;
  }
  
  if (!confirm(`คุณต้องการลบ Preset "${selectedKey}" ใช่หรือไม่?`)) return;
  
  delete globalVideoPresets[selectedKey];
  
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'video_presets', value: globalVideoPresets })
    });
    writeConsoleLine(`Preset "${selectedKey}" deleted`, 'success', 'videoConsole');
    renderVideoPresetsSelect('');
    alert(`ลบ Preset "${selectedKey}" สำเร็จ`);
  } catch (e) {
    writeConsoleLine(`Failed to delete preset: ${e.message}`, 'error', 'videoConsole');
  }
}

function buildVideoCombineSetValue(startNumber, amountInSet) {
  if (amountInSet <= 1) return String(startNumber);
  return `${startNumber}-${startNumber + amountInSet - 1}`;
}

function ensureVideoCombineSetRowCount(count) {
  const rows = document.getElementById('videoCombineSetRows');
  if (!rows) return [];

  while (rows.children.length < count) {
    rows.appendChild(createVideoCombineSetRow(''));
  }
  while (rows.children.length > count) {
    rows.lastElementChild?.remove();
  }

  refreshVideoCombineSetLabels();
  return Array.from(rows.querySelectorAll('.video-combine-set-row'));
}

function updateVideoCombineEndNumber() {
  const startInput = document.getElementById('videoCombineStartText');
  const amountInput = document.getElementById('videoCombineAmountText');
  const loopInput = document.getElementById('videoCombineLoopText');
  const endEl = document.getElementById('videoCombineEndNumber');
  if (!endEl) return;

  const startVal = parseInt(startInput?.value || '', 10);
  const amountVal = parseInt(amountInput?.value || '', 10);
  const loopVal = parseInt(loopInput?.value || '', 10);

  if (Number.isInteger(startVal) && startVal > 0 && Number.isInteger(amountVal) && amountVal > 0 && Number.isInteger(loopVal) && loopVal > 0) {
    endEl.textContent = String(startVal + (amountVal * loopVal) - 1);
  } else {
    endEl.textContent = '-';
  }
}

async function runVideoHelper(btnElement) {
  const modeVal = 'combine';
  const videoPrefix = document.getElementById('videoPrefixText');
  const prefixVal = videoPrefix ? videoPrefix.value.trim() : '';
  const consoleBox = document.getElementById('videoConsole');
  let outputPathVal = '';

  const videoSpeedInput = document.getElementById('videoSpeedText');
  const speedVal = videoSpeedInput ? videoSpeedInput.value.trim() : '1.0';

  // Collect active sets
  const activeSets = [];
  const subModeVal = 'view_channel';
  
  let combineSets = [];
  let durations = [];
  let transitions = [];
  let fadeDurations = [];
  let viewChannelData = null;
  
  const folderInput = document.getElementById('viewChannelFolderText');
  const folderVal = folderInput ? folderInput.value.trim() : '';
  if (!folderVal) {
    alert('Please select a target folder.');
    return;
  }
  
  const isBatch = document.getElementById('videoCombineBatchMode')?.checked;
  if (isBatch) {
    const subFoldersInput = document.getElementById('videoCombineSubFoldersText');
    const subFoldersVal = subFoldersInput ? subFoldersInput.value.trim() : '';
    if (!subFoldersVal) {
      alert('Please enter sub folders (e.g. 1,2,3 or 1-3) to process.');
      return;
    }
    const folderList = parseFolderRanges(subFoldersVal);
    if (folderList.length === 0) {
      alert('No valid sub folders parsed.');
      return;
    }
    outputPathVal = folderVal;
    combineSets = folderList.map(f => [f]);
  }
  
  const container = document.getElementById('viewDurationsContainer');
  if (container) {
    const durInputs = container.querySelectorAll('input[id^="viewDur"]');
    durInputs.forEach(input => {
      const val = input.value.trim();
      if (val) durations.push(val);
    });
    
    const children = container.children;
    for (let i = 1; i <= children.length; i++) {
      if (i === 1) {
        transitions.push('cut');
        fadeDurations.push(0);
      } else {
        const transSelect = document.getElementById(`viewTrans${i}`);
        const transVal = transSelect ? transSelect.value : 'cut';
        transitions.push(transVal);
        
        const fadeInput = document.getElementById(`viewFadeDur${i}`);
        const fadeVal = (transVal === 'fade' && fadeInput) ? parseFloat(fadeInput.value) || 0 : 0;
        fadeDurations.push(fadeVal);
      }
    }
  }
  if (durations.length === 0) {
    alert('Please enter at least one duration.');
    return;
  }
  const useBGM = document.getElementById('viewChannelUseBGM')?.checked !== false;
  viewChannelData = {
    audioPath: useBGM ? (document.getElementById('viewChannelAudioPath')?.value || '') : '',
    audioBoost: useBGM ? (document.getElementById('viewChannelAudioBoost')?.value || '') : '',
    videoAudioBoost: document.getElementById('viewChannelVideoAudioBoost')?.value || '',
    contrast: document.getElementById('viewChannelContrast')?.value || '',
    saturation: document.getElementById('viewChannelSaturation')?.value || '',
    brightness: document.getElementById('viewChannelBrightness')?.value || '',
    gamma: document.getElementById('viewChannelGamma')?.value || '',
    unsharp: document.getElementById('viewChannelUnsharp')?.value || ''
  };

  if (isBatch) {
    combineSets.forEach((folders, idx) => {
      const setObj = {
        index: `view_channel_combine_${idx + 1}`,
        label: `Set ${idx + 1}`,
        videoFile: null,
        imageFile: null,
        videoPathVal: '',
        imagePathVal: '',
        no: folders[0] || '',
        amount: String(folders.length || 1),
        foldersJson: JSON.stringify(folders),
        videoSpeed: speedVal,
        subMode: 'view_channel',
        durationsJson: JSON.stringify(durations),
        transitionsJson: JSON.stringify(transitions),
        fadeDurationsJson: JSON.stringify(fadeDurations),
        audioPath: viewChannelData.audioPath,
        audioBoost: viewChannelData.audioBoost,
        videoAudioBoost: viewChannelData.videoAudioBoost,
        contrast: viewChannelData.contrast,
        saturation: viewChannelData.saturation,
        brightness: viewChannelData.brightness,
        gamma: viewChannelData.gamma,
        unsharp: viewChannelData.unsharp
      };
      
      activeSets.push(setObj);
    });
  } else {
    // Single folder mode (target folder itself)
    const setObj = {
      index: 'combine_1',
      label: 'Combine',
      videoFile: null,
      imageFile: null,
      videoPathVal: '',
      imagePathVal: '',
      no: '',
      amount: '1',
      foldersJson: JSON.stringify([folderVal]),
      videoSpeed: speedVal,
      subMode: 'view_channel',
      durationsJson: JSON.stringify(durations),
      transitionsJson: JSON.stringify(transitions),
      fadeDurationsJson: JSON.stringify(fadeDurations),
      audioPath: viewChannelData.audioPath,
      audioBoost: viewChannelData.audioBoost,
      videoAudioBoost: viewChannelData.videoAudioBoost,
      contrast: viewChannelData.contrast,
      saturation: viewChannelData.saturation,
      brightness: viewChannelData.brightness,
      gamma: viewChannelData.gamma,
      unsharp: viewChannelData.unsharp
    };
    activeSets.push(setObj);
    outputPathVal = folderVal;
  }

  if (activeSets.length === 0) {
    alert('Please enter at least one Sub folder name/range to process in Combine.');
    return;
  }

  btnElement.disabled = true;
  btnElement.classList.add('loading');
  const btnText = btnElement.querySelector('.btn-text');
  if (btnText) btnText.textContent = 'Generating Batch...';
  else btnElement.textContent = 'Generating Batch...';
  
  if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Starting batch cover video rendering process...</div>';
  writeConsoleLine(`Video Helper: Packaging requests for ${activeSets.length} active sets...`, 'system', 'videoConsole');

  // Reset statuses of all active sets to Idle/Waiting
  for (const set of activeSets) {
    updateVideoSetStatus(set.index, 'Waiting...', '#ffb020');
  }

  let successCount = 0;
  let failCount = 0;
  let errorMessages = [];
  let globalOverwrite = null;
  let lastTotalChunks = null;

  const progressContainer = document.getElementById('videoHelperProgressContainer');
  const progressBar = document.getElementById('videoHelperProgressBar');
  const progressText = document.getElementById('videoHelperProgressText');
  
  if (progressContainer) progressContainer.classList.remove('hidden');
  if (progressBar) progressBar.style.width = '0%';
  if (progressText) progressText.textContent = `0% (0/${activeSets.length})`;

  for (const set of activeSets) {
    const { index, videoFile, imageFile, videoPathVal, imagePathVal, amount } = set;
    const setLabel = set.label || `Set ${index}`;
    updateVideoSetStatus(index, 'Generating...', '#8da6ff');

    writeConsoleLine(`[${setLabel}] Starting rendering...`, 'system', 'videoConsole');

    try {
      const formData = new FormData();
      if (videoFile) {
        formData.append('video', videoFile);
      }
      if (imageFile) {
        formData.append('image', imageFile);
      }
      formData.append('video_path', videoPathVal);
      formData.append('image_path', imagePathVal);
      formData.append('output_path', outputPathVal);
      formData.append('prefix', prefixVal);
      formData.append('mode', modeVal);
      formData.append('amount', set.amount || '');
      if (set.no) {
        formData.append('no', set.no);
      }
      if (set.foldersJson) {
        formData.append('folders_json', set.foldersJson);
      }
      if (set.subMode) {
        formData.append('sub_mode', set.subMode);
      }
      if (set.durationsJson) {
        formData.append('durations_json', set.durationsJson);
      }
      if (set.transitionsJson) {
        formData.append('transitions_json', set.transitionsJson);
      }
      if (set.fadeDurationsJson) {
        formData.append('fade_durations_json', set.fadeDurationsJson);
      }
      if (set.audioPath) {
        formData.append('audio_path', set.audioPath);
      }
      if (set.audioBoost) {
        formData.append('audio_boost', set.audioBoost);
      }
      if (set.videoAudioBoost) {
        formData.append('video_audio_boost', set.videoAudioBoost);
      }
      if (set.contrast) formData.append('contrast', set.contrast);
      if (set.saturation) formData.append('saturation', set.saturation);
      if (set.brightness) formData.append('brightness', set.brightness);
      if (set.gamma) formData.append('gamma', set.gamma);
      if (set.unsharp) formData.append('unsharp', set.unsharp);
      if (set.videoSpeed) formData.append('video_speed', set.videoSpeed);

      // Watermark settings from UI
      const wmText = document.getElementById('videoWatermarkText')?.value || '';
      if (wmText) {
        formData.append('watermark_text', wmText);
        formData.append('watermark_font', document.getElementById('videoWatermarkFont')?.value || 'arial');
        formData.append('watermark_position', document.getElementById('videoWatermarkPosition')?.value || 'bottom-right');
        formData.append('watermark_opacity', document.getElementById('videoWatermarkOpacity')?.value || '0.5');
        formData.append('watermark_font_size', document.getElementById('videoWatermarkFontSize')?.value || '72');
        formData.append('watermark_color', document.getElementById('videoWatermarkColorHex')?.value || '#ffffff');
        formData.append('watermark_border_width', document.getElementById('videoWatermarkBorderWidth')?.value || '0');
      }

      const jobId = 'job_' + Date.now() + '_' + Math.random().toString(36).substring(7);
      formData.append('job_id', jobId);

      const progressInterval = setInterval(async () => {
        try {
          const pRes = await fetch(`/api/video/progress?job_id=${jobId}`);
          if (pRes.ok) {
            const pData = await pRes.json();
            updateVideoSetStatus(index, `Gen... ${pData.percent}% (${pData.status})`, '#8da6ff');
            
            // Check for Chunk X/Y pattern to update bottom progress text
            const chunkMatch = pData.status && pData.status.match(/\[Chunk\s+(\d+)\/(\d+)\]/);
            if (chunkMatch) {
              const currentChunk = parseInt(chunkMatch[1]);
              const totalChunks = parseInt(chunkMatch[2]);
              lastTotalChunks = totalChunks;
              if (progressBar) progressBar.style.width = `${pData.percent}%`;
              if (progressText) progressText.textContent = `${pData.percent}% (${currentChunk - 1}/${totalChunks})`;
            } else {
              if (pData.percent !== undefined) {
                if (progressBar) progressBar.style.width = `${pData.percent}%`;
                const completed = successCount + failCount;
                if (progressText) progressText.textContent = `${pData.percent}% (${completed}/${activeSets.length})`;
              }
            }
          }
        } catch (e) {}
      }, 1000);

      let response;
      try {
        response = await fetch('/api/video/make-cover', {
          method: 'POST',
          body: formData
        });
      } finally {
        clearInterval(progressInterval);
      }
      
      if (!response.ok) {
        const errMsg = await getErrorFromResponse(response);
        throw new Error(errMsg);
      }

      const res = await response.json();
      
      if (res.ok) {
        if (res.skipped) {
          let wantOverwrite = false;
          if (globalOverwrite === null) {
            globalOverwrite = confirm(`ไฟล์ปลายทางมีอยู่แล้ว:\n${res.output_path}\n\nคุณต้องการเขียนทับ (Overwrite) ไฟล์เดิมทั้งหมดในรอบนี้หรือไม่?`);
          }
          wantOverwrite = globalOverwrite;
          if (wantOverwrite) {
            writeConsoleLine(`[${setLabel}] User confirmed overwrite. Re-processing...`, 'system', 'videoConsole');
            formData.append('overwrite', 'true');
            const retryJobId = 'job_' + Date.now() + '_' + Math.random().toString(36).substring(7);
            formData.set('job_id', retryJobId); // Update job ID for retry
            
            const retryInterval = setInterval(async () => {
              try {
                const pRes = await fetch(`/api/video/progress?job_id=${retryJobId}`);
                if (pRes.ok) {
                  const pData = await pRes.json();
                  updateVideoSetStatus(index, `Gen... ${pData.percent}% (${pData.status})`, '#8da6ff');
                  
                  // Check for Chunk X/Y pattern to update bottom progress text
                  const chunkMatch = pData.status && pData.status.match(/\[Chunk\s+(\d+)\/(\d+)\]/);
                  if (chunkMatch) {
                    const currentChunk = parseInt(chunkMatch[1]);
                    const totalChunks = parseInt(chunkMatch[2]);
                    lastTotalChunks = totalChunks;
                    if (progressBar) progressBar.style.width = `${pData.percent}%`;
                    if (progressText) progressText.textContent = `${pData.percent}% (${currentChunk - 1}/${totalChunks})`;
                  } else {
                    if (pData.percent !== undefined) {
                      if (progressBar) progressBar.style.width = `${pData.percent}%`;
                      const completed = successCount + failCount;
                      if (progressText) progressText.textContent = `${pData.percent}% (${completed}/${activeSets.length})`;
                    }
                  }
                }
              } catch (e) {}
            }, 1000);

            let retryRes;
            try {
              retryRes = await fetch('/api/video/make-cover', { method: 'POST', body: formData });
            } finally {
              clearInterval(retryInterval);
            }
            if (!retryRes.ok) {
              const errMsg = await getErrorFromResponse(retryRes);
              throw new Error(errMsg);
            }
            const retryData = await retryRes.json();
            
            if (retryData.ok) {
              writeConsoleLine(`[${setLabel}] Success! Output video generated at: ${retryData.output_path}`, 'success', 'videoConsole');
              updateVideoSetStatus(index, 'Done', '#10a37f');
              successCount++;
            } else {
              const err = retryData.detail || 'Unknown error';
              writeConsoleLine(`[${setLabel}] Failed on retry: ${err}`, 'error', 'videoConsole');
              updateVideoSetStatus(index, 'Failed', '#ff4a4a', err);
              errorMessages.push(`[${setLabel}] ${err}`);
              failCount++;
            }
          } else {
            writeConsoleLine(`[${setLabel}] Skipped by user.`, 'system', 'videoConsole');
            updateVideoSetStatus(index, 'Done', '#10a37f');
            successCount++;
          }
        } else {
          writeConsoleLine(`[${setLabel}] Success! Output video generated at: ${res.output_path}`, 'success', 'videoConsole');
          updateVideoSetStatus(index, 'Done', '#10a37f');
          successCount++;
        }
      } else {
        const err = res.detail || 'Unknown error';
        writeConsoleLine(`[${setLabel}] Failed: ${err}`, 'error', 'videoConsole');
        updateVideoSetStatus(index, 'Failed', '#ff4a4a', err);
        errorMessages.push(`[${setLabel}] ${err}`);
        failCount++;
      }
    } catch (e) {
      writeConsoleLine(`[${setLabel}] Error: ${e.message}`, 'error', 'videoConsole');
      updateVideoSetStatus(index, 'Error', '#ff4a4a', e.message);
      errorMessages.push(`[${setLabel}] Exception: ${e.message}`);
      failCount++;
    }
    
    const completed = successCount + failCount;
    const percent = Math.round((completed / activeSets.length) * 100);
    if (progressBar) progressBar.style.width = `${percent}%`;
    if (lastTotalChunks && activeSets.length === 1) {
      if (successCount > 0 && failCount === 0) {
        if (progressText) progressText.textContent = `100% (${lastTotalChunks}/${lastTotalChunks})`;
      } else {
        if (progressText) progressText.textContent = `${percent}% (${completed}/${activeSets.length})`;
      }
    } else {
      if (progressText) progressText.textContent = `${percent}% (${completed}/${activeSets.length})`;
    }
  }

  writeConsoleLine(`Batch Complete! Success: ${successCount}, Failed: ${failCount}`, 'system', 'videoConsole');
  
  let alertMsg = `Batch Process Complete!<br>Success: ${successCount}<br>Failed: ${failCount}`;
  if (errorMessages.length > 0) {
    alertMsg += `<br><br>Errors:<br>` + errorMessages.join('<br>');
  }
  showToast(alertMsg, failCount > 0 ? 'error' : 'success');

  btnElement.disabled = false;
  btnElement.classList.remove('loading');
  const endBtnText = btnElement.querySelector('.btn-text');
  if (endBtnText) endBtnText.textContent = 'Run';
  else btnElement.textContent = 'Run';
}

async function setVideoOutputDefault() {
  const input = document.getElementById('videoOutputPathText');
  const val = input ? input.value.trim() : '';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'video_output_path', value: val })
    });
    writeConsoleLine(`Video output path default saved: ${val || 'None'}`, 'success', 'videoConsole');
    alert(`Default video output path set to: ${val || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default video output path: ${e.message}`, 'error', 'videoConsole');
  }
}

async function setVideoPrefixDefault() {
  const input = document.getElementById('videoPrefixText');
  const val = input ? input.value.trim() : '';
  videoPrefixCombine = val;
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'video_prefix_combine', value: val })
    });
    writeConsoleLine(`Video prefix default saved: ${val || 'None'}`, 'success', 'videoConsole');
    alert(`Default video prefix set to: ${val || 'None'}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default video prefix: ${e.message}`, 'error', 'videoConsole');
  }
}

async function setVideoSpeedDefault() {
  const input = document.getElementById('videoSpeedText');
  const val = input ? input.value.trim() : '1.0';
  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'video_speed', value: val })
    });
    writeConsoleLine(`Video speed default saved: ${val}`, 'success', 'videoConsole');
    alert(`Default video speed set to: ${val}`);
  } catch (e) {
    writeConsoleLine(`Failed to set default video speed: ${e.message}`, 'error', 'videoConsole');
  }
}

async function setVideoWatermarkDefault() {
  const text = document.getElementById('videoWatermarkText')?.value || '';
  const font = document.getElementById('videoWatermarkFont')?.value || 'arial';
  const pos = document.getElementById('videoWatermarkPosition')?.value || 'bottom-right';
  const opacity = document.getElementById('videoWatermarkOpacity')?.value || '0.5';
  const size = document.getElementById('videoWatermarkFontSize')?.value || '72';
  const color = document.getElementById('videoWatermarkColorHex')?.value || '#ffffff';
  const border = document.getElementById('videoWatermarkBorderWidth')?.value || '0';
  
  try {
    await jsonFetch('/api/config/set-defaults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updates: {
          video_watermark_text: text,
          video_watermark_font: font,
          video_watermark_position: pos,
          video_watermark_opacity: opacity,
          video_watermark_font_size: size,
          video_watermark_color: color,
          video_watermark_border_width: border
        }
      })
    });
    writeConsoleLine(`Video watermark defaults saved`, 'success', 'videoConsole');
    alert(`บันทึกค่าเริ่มต้นของลายน้ำเรียบร้อยแล้ว`);
  } catch (e) {
    writeConsoleLine(`Failed to set default video watermark: ${e.message}`, 'error', 'videoConsole');
  }
}


async function saveImagePrompts(silent = false) {
  const isSilent = silent === true;
  commitCurrentRoundFromDOM();
  const msg = document.getElementById('imagePromptMsg');
  if (!isSilent) {
    msg.classList.remove('error');
    msg.textContent = 'Saving...';
  }
  try {
    const currentConfig = await jsonFetch('/api/config');
    const firstWaitInput = document.getElementById('firstTimeWaitingInput');
    const intervalInput = document.getElementById('checkIntervalInput');
    const maxChecksInput = document.getElementById('maxChecksInput');
    const chatgptChatModeSelect = document.getElementById('chatgptChatModeSelect');

    const payload = { 
      ...currentConfig, 
      chatgpt_url: chatgptUrl,
      first_time_waiting: firstWaitInput ? parseInt(firstWaitInput.value, 10) || 60 : 60,
      check_interval_seconds: intervalInput ? parseInt(intervalInput.value, 10) || 60 : 60,
      max_checks: maxChecksInput ? parseInt(maxChecksInput.value, 10) || 3 : 3,
      chatgpt_chat_mode: chatgptChatModeSelect ? chatgptChatModeSelect.value : 'new',
    };
    
    // Clear old image generation keys from payload to avoid retaining deleted rounds
    for (const k in payload) {
      if (k === 'image_prompts' || k.startsWith('image_prompts_') || 
          k === 'image_prompt_statuses' || k.startsWith('image_prompt_statuses_') || 
          k.startsWith('reference_image_round_') || k.startsWith('reference_images_dir_round_') || 
          k.startsWith('round_active_')) {
        delete payload[k];
      }
    }
    
    const activeRounds = getActiveRounds();
    // Populate all 20 rounds of prompts and statuses
    for (let r = 1; r <= getImageGenMaxRound(); r++) {
      const p_key = r === 1 ? 'image_prompts' : `image_prompts_${r}`;
      const s_key = r === 1 ? 'image_prompt_statuses' : `image_prompt_statuses_${r}`;
      payload[p_key] = promptsByRound[r] || [];
      payload[s_key] = statusesByRound[r] || [];

      // Populate active state per round
      payload[`round_active_${r}`] = activeRounds.has(r);
      
      // Populate folder path per round
      payload[`reference_images_dir_round_${r}`] = refImagesDirByRound[r] || '';

      // Populate all reference images per round
      const refImgs = refImagesByRound[r] || ["", "", "", "", "", "", ""];
      for (let i = 1; i <= 7; i++) {
        payload[`reference_image_round_${r}_${i}`] = refImgs[i - 1] || '';
      }
    }
    
    // Also populate root level reference images (for backward compatibility / default behavior, we use Round 1's)
    const round1Refs = refImagesByRound[1] || ["", "", "", "", "", "", ""];
    payload.reference_image = round1Refs[0] || '';
    payload.reference_image_2 = round1Refs[1] || '';
    payload.reference_image_3 = round1Refs[2] || '';
    payload.reference_image_4 = round1Refs[3] || '';
    payload.reference_image_5 = round1Refs[4] || '';
    payload.reference_image_6 = round1Refs[5] || '';
    payload.reference_image_7 = round1Refs[6] || '';
    payload.reference_images_dir = refImagesDirByRound[1] || '';
    
    await jsonFetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    // Save active round's reference images as defaults automatically
    const currentRefs = refImagesByRound[currentPromptRound] || ["", "", "", "", "", "", ""];
    const folderPath = refImagesDirByRound[currentPromptRound] || '';
    try {
      await jsonFetch('/api/config/reference-image/default', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          reference_image: currentRefs[0] || '', 
          reference_image_2: currentRefs[1] || '', 
          reference_image_3: currentRefs[2] || '',
          reference_image_4: currentRefs[3] || '',
          reference_image_5: currentRefs[4] || '',
          reference_image_6: currentRefs[5] || '',
          reference_image_7: currentRefs[6] || '',
          reference_images_dir: folderPath
        })
      });
    } catch (defaultErr) {
      console.warn("Failed to automatically save default reference images:", defaultErr);
    }
    if (typeof updateImageGenTabIndicators === 'function') {
      updateImageGenTabIndicators();
    }
    
    if (!isSilent) {
      msg.textContent = `Round ${currentPromptRound} and other tabs saved successfully!`;
      writeConsoleLine('Image generation prompts and reference images saved successfully.', 'success', 'imageConsole');
      showToast('Image generation prompts saved successfully!', 'success');
    }
  } catch (e) {
    if (!isSilent) {
      msg.textContent = e.message;
      msg.classList.add('error');
      writeConsoleLine(`Failed to save prompts: ${e.message}`, 'error', 'imageConsole');
      showToast(`Failed to save prompts: ${e.message}`, 'error');
    }
  }
}

async function deleteAllImagePrompts() {
  if (!confirm(`Are you sure you want to delete all generation prompts and reference images across ALL ROUNDS?`)) return;

  const list = document.getElementById('imagePromptList');
  if (list) {
    list.innerHTML = '';
  }
  
  const maxR = getImageGenMaxRound();
  for (let r = 1; r <= maxR; r++) {
    promptsByRound[r] = [];
    statusesByRound[r] = [];
    refImagesByRound[r] = ["", "", "", "", "", "", ""];
    refImagesDirByRound[r] = "";
  }
  
  const dirInput = document.getElementById('cfg_ref_images_dir');
  if (dirInput) dirInput.value = '';
  
  renderSelectedRefImagesList();
  renderDropdownOptions();
  updateImageGenButtonsState();
  await saveImagePrompts();
  showToast('All rounds cleared successfully', 'success');
}

// Write line to terminal console
function writeConsoleLine(text, type = 'info', consoleId = 'ddcmConsole') {
  const consoleBox = document.getElementById(consoleId);
  if (!consoleBox) return;

  const line = document.createElement('div');
  line.className = `console-line ${type}`;
  line.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  consoleBox.appendChild(line);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

// SSE Logging Stream setup
let logSource = null;
function setupLogStream() {
  if (logSource) {
    logSource.close();
  }
  
  logSource = new EventSource('/logs');
  
  logSource.addEventListener('status', (e) => {
    writeConsoleLine(`Log system status: ${e.data}`, 'system', 'ddcmConsole');
  });

  logSource.addEventListener('log', (e) => {
    const txt = e.data;
    const type = (txt.toLowerCase().includes('error') || txt.toLowerCase().includes('failed') || txt.toLowerCase().includes('exception')) ? 'error' :
                 (txt.toLowerCase().includes('success') || txt.toLowerCase().includes('completed') || txt.toLowerCase().includes('successfully') || txt.toLowerCase().includes('done') || txt.toLowerCase().includes('finish')) ? 'success' : 'info';
    
    writeConsoleLine(txt, type, 'ddcmConsole');
    // Also mirror logs to imageConsole if it's active
    if (document.getElementById('imageGenView').classList.contains('active') || !document.getElementById('imageGenView').classList.contains('hidden')) {
      writeConsoleLine(txt, type, 'imageConsole');
    }
    // Mirror logs to videoConsole if video helper is active
    const videoHelper = document.getElementById('videoHelperView');
    if (videoHelper && !videoHelper.classList.contains('hidden')) {
      writeConsoleLine(txt, type, 'videoConsole');
    }

    // Cooldown parser and sync
    if (txt.includes("First Time Waiting: เหลืออีก")) {
      const match = txt.match(/เหลืออีก\s+(\d+)\s+วินาที/);
      if (match) {
        const secs = parseInt(match[1], 10);
        cooldownStage = 'first_wait';
        cooldownTimeLeft = secs;
        const tracker = document.getElementById('cooldownTracker');
        const rSpan = document.getElementById('cooldownRound');
        const tSpan = document.getElementById('cooldownTime');
        if (tracker) tracker.style.display = 'block';
        if (rSpan) rSpan.textContent = `First Time Waiting`;
        if (tSpan) tSpan.textContent = `${secs} วินาที`;
      }
    } else if (txt.includes("Interval Check ครั้งที่")) {
      const matchRound = txt.match(/ครั้งที่\s+(\d+)/);
      const matchSecs = txt.match(/เหลืออีก\s+(\d+)\s+วินาที/);
      if (matchSecs) {
        const secs = parseInt(matchSecs[1], 10);
        const rnd = matchRound ? parseInt(matchRound[1], 10) : cooldownCheckCount;
        cooldownStage = 'interval';
        cooldownCheckCount = rnd;
        cooldownTimeLeft = secs;
        const tracker = document.getElementById('cooldownTracker');
        const rSpan = document.getElementById('cooldownRound');
        const tSpan = document.getElementById('cooldownTime');
        if (tracker) tracker.style.display = 'block';
        if (rSpan) rSpan.textContent = `Interval (เช็ครอบที่ ${rnd}/${cooldownMaxChecks})`;
        if (tSpan) tSpan.textContent = `${secs} วินาที`;
      }
    } else if (txt.includes("ตรวจพบปุ่ม Send พร้อมใช้งานแล้ว") || txt.includes("เจเนอเรตเสร็จสิ้น") || txt.includes("ส่ง prompt เรียบร้อยแล้ว") || txt.includes("Completed successfully!") || txt.includes("หยุดการทำงาน")) {
      stopFrontendCooldown();
    }
  });

  logSource.addEventListener('ping', () => {
    // heartbeat
  });

  logSource.onerror = () => {
    writeConsoleLine('SSE connection lost. Reconnecting...', 'error', 'ddcmConsole');
  };
}

// Trigger automation step
async function executeStep(stepEndpoint, payload = {}, btnElement = null, consoleId = 'ddcmConsole') {
  if (btnElement) {
    btnElement.classList.add('loading');
    btnElement.disabled = true;
  }
  
  let success = false;
  try {
    writeConsoleLine(`Executing action: ${stepEndpoint}...`, 'system', consoleId);
    const response = await jsonFetch(stepEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    writeConsoleLine(`Action completed: ${stepEndpoint}`, 'success', consoleId);
    success = true;
  } catch (e) {
    writeConsoleLine(`Action failed: ${e.message}`, 'error', consoleId);
    success = false;
  } finally {
    if (btnElement) {
      btnElement.classList.remove('loading');
      btnElement.disabled = false;
    }
  }
  return success;
}

function getActiveRounds() {
  const input = document.getElementById('activeRoundsInput');
  const activeRounds = new Set();
  const maxRound = getImageGenMaxRound();
  if (!input) {
    for (let r = 1; r <= maxRound; r++) {
      activeRounds.add(r);
    }
    return activeRounds;
  }
  const val = input.value.trim().toLowerCase();
  if (!val) return activeRounds;
  
  if (val === 'all') {
    for (let r = 1; r <= maxRound; r++) {
      activeRounds.add(r);
    }
    return activeRounds;
  }
  
  const parts = val.split(',');
  for (let part of parts) {
    part = part.trim();
    if (!part) continue;
    
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (!isNaN(start) && !isNaN(end)) {
        const from = Math.min(start, end);
        const to = Math.max(start, end);
        for (let i = from; i <= to; i++) {
          if (i >= 1 && i <= maxRound) {
            activeRounds.add(i);
          }
        }
      }
    } else {
      const num = parseInt(part, 10);
      if (!isNaN(num) && num >= 1 && num <= maxRound) {
        activeRounds.add(num);
      }
    }
  }
  return activeRounds;
}

function saveImageGenActiveState() {
  const inputEl = document.getElementById('activeRoundsInput');
  if (inputEl) {
    localStorage.setItem('imageGenActiveRoundsInput', inputEl.value.trim());
  }
}

// Initialize steps listeners
  function renderImageGenTabs() {
    const container = document.getElementById('promptTabsContainer');
    if (!container) return;
    container.innerHTML = '';
    
    let savedActiveInput = localStorage.getItem('imageGenActiveRoundsInput');
    if (savedActiveInput === null) {
      savedActiveInput = 'all';
      localStorage.setItem('imageGenActiveRoundsInput', savedActiveInput);
    }
    const activeRoundsInput = document.getElementById('activeRoundsInput');
    if (activeRoundsInput && !activeRoundsInput.value) {
      activeRoundsInput.value = savedActiveInput;
    }

    for (let r = 1; r <= getImageGenMaxRound(); r++) {
      // Tab Button
      const btn = document.createElement('button');
      btn.className = 'prompt-tab-btn' + (r === 1 ? ' active' : '');
      btn.dataset.round = r;
      btn.style.cssText = `display: inline-flex; align-items: center; justify-content: center; padding: 4px 10px; font-size: 0.8rem; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); cursor: pointer; white-space: nowrap; height: 35px; flex-shrink: 0; min-width: 45px;`;
      if (r === 1) {
        btn.style.background = 'rgba(255,255,255,0.05)';
        btn.style.color = '#fff';
        btn.style.borderColor = 'rgba(255,255,255,0.15)';
        btn.style.fontWeight = 'bold';
      } else {
        btn.style.background = 'transparent';
        btn.style.color = 'rgba(255,255,255,0.6)';
      }
      btn.innerHTML = `R${r}`;
      
      btn.addEventListener('click', () => {
        commitCurrentRoundFromDOM();
        currentPromptRound = r;
        document.querySelectorAll('.prompt-tab-btn').forEach(b => {
          const isCurrent = parseInt(b.dataset.round) === currentPromptRound;
          b.classList.toggle('active', isCurrent);
          b.style.background = isCurrent ? 'rgba(255,255,255,0.05)' : 'transparent';
          b.style.color = isCurrent ? '#fff' : 'rgba(255,255,255,0.6)';
          b.style.borderColor = isCurrent ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.1)';
          b.style.fontWeight = isCurrent ? 'bold' : 'normal';
        });
        renderImagePromptsForRound(currentPromptRound);
      });
      
      container.appendChild(btn);
    }

    updateImageGenTabIndicators();
  }

  function updateImageGenTabIndicators() {
    document.querySelectorAll('.prompt-tab-btn').forEach(btn => {
      const r = parseInt(btn.dataset.round);
      btn.innerHTML = `R${r}`;
    });
  }
  function updateDurationsSum() {
    let total = 0;
    const container = document.getElementById('viewDurationsContainer');
    if (container) {
      const children = container.children;
      for (let i = 1; i <= children.length; i++) {
        const durInput = document.getElementById(`viewDur${i}`);
        if (durInput) {
          const val = parseFloat(durInput.value);
          if (!isNaN(val) && val > 0) {
            total += val;
          }
        }
        if (i > 1) {
          const transSelect = document.getElementById(`viewTrans${i}`);
          const fadeInput = document.getElementById(`viewFadeDur${i}`);
          if (transSelect && transSelect.value === 'fade' && fadeInput) {
            const fadeVal = parseFloat(fadeInput.value);
            if (!isNaN(fadeVal) && fadeVal > 0) {
              total -= fadeVal;
            }
          }
        }
      }
    }
    const totalEl = document.getElementById('viewTotalDuration');
    if (totalEl) {
      totalEl.textContent = Math.max(0, total).toFixed(2) + ' วินาที';
    }
  }

function initWorkflowActionListeners() {
  document.getElementById('clearImageConsoleBtn').addEventListener('click', () => {
    const consoleBox = document.getElementById('imageConsole');
    if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
  });


  // Active Rounds Input change binding for Image Gen
  const activeRoundsInput = document.getElementById('activeRoundsInput');
  if (activeRoundsInput) {
    activeRoundsInput.addEventListener('change', () => {
      saveImageGenActiveState();
      saveImagePrompts(true);
    });
    activeRoundsInput.addEventListener('input', () => {
      saveImageGenActiveState();
    });
  }

  const addRoundBtn = document.getElementById('addRoundBtn');
  if (addRoundBtn) {
    addRoundBtn.addEventListener('click', () => {
      const nextRound = getImageGenMaxRound() + 1;
      initImageGenRound(nextRound);
      renderImageGenTabs();
      // Auto-switch to new round
      const newTab = document.querySelector(`.prompt-tab-btn[data-round="${nextRound}"]`);
      if (newTab) {
        newTab.click();
        newTab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
      saveImagePrompts(true);
    });
  }

  const resetAllRoundsBtn = document.getElementById('resetAllRoundsBtn');
  const resetAllRoundsBtn2 = document.getElementById('resetAllRoundsBtn2');
  
  const handleResetAll = async () => {
    if (!confirm('ยืนยันลบ Round ทั้งหมดและรีเซ็ตค่า? (การเปลี่ยนแปลงนี้จะเคลียร์ข้อมูลพรอพต์ทั้งหมด)')) return;
    promptsByRound = { 1: [] };
    statusesByRound = { 1: [] };
    refImagesByRound = { 1: ["", "", "", "", "", "", ""] };
    refImagesDirByRound = { 1: "" };
    currentPromptRound = 1;
    
    // Clear localStorage active state
    localStorage.removeItem('imageGenActiveRoundsState');
    localStorage.removeItem('imageGenActiveRoundsInput');
    
    renderImageGenTabs();
    renderImagePromptsForRound(1);
    renderSelectedRefImagesList();
    await saveImagePrompts(true);
    showToast('รีเซ็ตทุก Round สำเร็จ', 'success');
  };

  if (resetAllRoundsBtn) {
    resetAllRoundsBtn.addEventListener('click', handleResetAll);
  }
  if (resetAllRoundsBtn2) {
    resetAllRoundsBtn2.addEventListener('click', handleResetAll);
  }

  document.getElementById('addImagePromptBtn').addEventListener('click', () => {
    document.getElementById('imagePromptList').appendChild(imagePromptRowTemplate(''));
    updateImageGenButtonsState();
  });

  document.getElementById('saveImagePromptsBtn').addEventListener('click', saveImagePrompts);
  document.getElementById('deleteAllImagePromptsBtn').addEventListener('click', deleteAllImagePrompts);
  
  const setUrlBtn = document.getElementById('setChatgptUrlDefaultBtn');
  if (setUrlBtn) {
    setUrlBtn.addEventListener('click', setChatgptUrlDefault);
  }

  const setChatgptChatModeBtn = document.getElementById('setChatgptChatModeDefaultBtn');
  if (setChatgptChatModeBtn) {
    setChatgptChatModeBtn.addEventListener('click', setChatgptChatModeDefault);
  }

  const setCheckSettingsBtn = document.getElementById('setCheckSettingsDefaultBtn');
  if (setCheckSettingsBtn) {
    setCheckSettingsBtn.addEventListener('click', setCheckSettingsDefault);
  }

  const firstTimeWaitingInput = document.getElementById('firstTimeWaitingInput');
  if (firstTimeWaitingInput) {
    firstTimeWaitingInput.addEventListener('change', () => saveImagePrompts(true));
  }
  const checkIntervalInput = document.getElementById('checkIntervalInput');
  if (checkIntervalInput) {
    checkIntervalInput.addEventListener('change', () => saveImagePrompts(true));
  }
  const maxChecksInput = document.getElementById('maxChecksInput');
  if (maxChecksInput) {
    maxChecksInput.addEventListener('change', () => saveImagePrompts(true));
  }
  const chatgptChatModeSelect = document.getElementById('chatgptChatModeSelect');
  if (chatgptChatModeSelect) {
    chatgptChatModeSelect.addEventListener('change', () => saveImagePrompts(true));
  }

  const stopGenerationBtn = document.getElementById('btn_stop_generation');
  if (stopGenerationBtn) {
    stopGenerationBtn.addEventListener('click', async () => {
      shouldStopGeneration = true;
      stopFrontendCooldown();
      writeConsoleLine('Force Stop: Requesting immediate cancellation...', 'warning', 'imageConsole');
      stopGenerationBtn.disabled = true;
      const btnText = stopGenerationBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'Stopping...';
      else stopGenerationBtn.textContent = 'Stopping...';

      const select = document.getElementById('profileSelect');
      const selected = (profileCache || []).find(x => x.name === select?.value);
      const port = selected ? Number(selected.debug_port || 9222) : 9222;

      try {
        writeConsoleLine(`Force Stop: Stopping active operations on port ${port}...`, 'warning', 'imageConsole');
        const res = await jsonFetch('/api/profiles/force-kill', {
          method: 'POST',
          body: JSON.stringify({ port: port })
        });
        if (res && res.ok) {
          writeConsoleLine(`Force Stop: Successfully stopped operations on port ${port}.`, 'success', 'imageConsole');
        } else {
          writeConsoleLine(`Force Stop: Operation stop status: ${res ? res.message : 'Unknown'}`, 'info', 'imageConsole');
        }
      } catch (err) {
        writeConsoleLine(`Force Stop: Error calling force-kill endpoint: ${err.message}`, 'error', 'imageConsole');
      }
    });
  }
  const runVideoBtn = document.getElementById('runVideoHelperBtn');
  if (runVideoBtn) {
    runVideoBtn.addEventListener('click', (e) => runVideoHelper(e.currentTarget));
  }





  const viewStaticInputs = ['viewChannelAudioPath', 'viewChannelFolderText', 'viewChannelUseBGM', 'videoSpeedText'];
  viewStaticInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => { updateTooltips(); updateDurationsSum(); });
      el.addEventListener('change', () => { updateTooltips(); updateDurationsSum(); });
    }
  });

  const addBtn = document.getElementById('addDurationFieldBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      const container = document.getElementById('viewDurationsContainer');
      const count = container ? container.children.length : 5;
      syncDurationFields(count + 1);
    });
  }

  const removeBtn = document.getElementById('removeDurationFieldBtn');
  if (removeBtn) {
    removeBtn.addEventListener('click', () => {
      const container = document.getElementById('viewDurationsContainer');
      const count = container ? container.children.length : 5;
      if (count > 1) {
        syncDurationFields(count - 1);
      }
    });
  }

  const presetSelect = document.getElementById('videoPresetSelect');
  if (presetSelect) {
    presetSelect.addEventListener('change', (e) => {
      applyVideoPreset(e.target.value);
    });
  }

  const savePresetBtn = document.getElementById('saveVideoPresetBtn');
  if (savePresetBtn) {
    savePresetBtn.addEventListener('click', () => {
      saveVideoPreset();
    });
  }

  const deletePresetBtn = document.getElementById('deleteVideoPresetBtn');
  if (deletePresetBtn) {
    deletePresetBtn.addEventListener('click', () => {
      deleteVideoPreset();
    });
  }

  // Flow Video presets
  const flowVideoPresetSelect = document.getElementById('flowVideoPresetSelect');
  if (flowVideoPresetSelect) {
    flowVideoPresetSelect.addEventListener('change', (e) => {
      const presetName = e.target.value;
      localStorage.setItem('flowVideoLastPreset', presetName);
      applyFlowVideoPreset(presetName);
    });
  }
  const saveFlowVideoPresetBtn = document.getElementById('saveFlowVideoPresetBtn');
  if (saveFlowVideoPresetBtn) {
    saveFlowVideoPresetBtn.addEventListener('click', () => {
      saveFlowVideoPreset();
    });
  }
  const deleteFlowVideoPresetBtn = document.getElementById('deleteFlowVideoPresetBtn');
  if (deleteFlowVideoPresetBtn) {
    deleteFlowVideoPresetBtn.addEventListener('click', () => {
      deleteFlowVideoPreset();
    });
  }

  // Flow Prompt-Only presets
  const flowPoPresetSelect = document.getElementById('flowPoPresetSelect');
  if (flowPoPresetSelect) {
    flowPoPresetSelect.addEventListener('change', (e) => {
      applyFlowPoPreset(e.target.value);
    });
  }
  const saveFlowPoPresetBtn = document.getElementById('saveFlowPoPresetBtn');
  if (saveFlowPoPresetBtn) {
    saveFlowPoPresetBtn.addEventListener('click', () => {
      saveFlowPoPreset();
    });
  }
  const deleteFlowPoPresetBtn = document.getElementById('deleteFlowPoPresetBtn');
  if (deleteFlowPoPresetBtn) {
    deleteFlowPoPresetBtn.addEventListener('click', () => {
      deleteFlowPoPreset();
    });
  }

  const useBGMCheckbox = document.getElementById('viewChannelUseBGM');
  if (useBGMCheckbox) {
    useBGMCheckbox.addEventListener('change', () => {
      const bgmGroup = document.getElementById('videoBGMInputsGroup');
      if (bgmGroup) {
        bgmGroup.classList.toggle('hidden', !useBGMCheckbox.checked);
      }
      updateTooltips();
    });
  }

  // Trigger initial UI update on load
  setTimeout(() => {
    updateCombineBatchUI();
    updateDurationsSum();
  }, 100);

  const clearVideoConsole = document.getElementById('clearVideoConsoleBtn');
  if (clearVideoConsole) {
    clearVideoConsole.addEventListener('click', () => {
      const consoleBox = document.getElementById('videoConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }

  const setVideoOutputBtn = document.getElementById('setVideoOutputDefaultBtn');
  if (setVideoOutputBtn) setVideoOutputBtn.addEventListener('click', setVideoOutputDefault);

  const setVideoPrefixBtn = document.getElementById('setVideoPrefixDefaultBtn');
  if (setVideoPrefixBtn) setVideoPrefixBtn.addEventListener('click', setVideoPrefixDefault);

  const setVideoSpeedBtn = document.getElementById('setVideoSpeedDefaultBtn');
  if (setVideoSpeedBtn) setVideoSpeedBtn.addEventListener('click', setVideoSpeedDefault);

  const setVideoWatermarkBtn = document.getElementById('setVideoWatermarkDefaultBtn');
  if (setVideoWatermarkBtn) setVideoWatermarkBtn.addEventListener('click', setVideoWatermarkDefault);

  // Link watermark color inputs
  const watermarkColor = document.getElementById('videoWatermarkColor');
  const watermarkColorHex = document.getElementById('videoWatermarkColorHex');
  if (watermarkColor && watermarkColorHex) {
    watermarkColor.addEventListener('input', (e) => {
      watermarkColorHex.value = e.target.value;
    });
    watermarkColorHex.addEventListener('input', (e) => {
      let val = e.target.value;
      if (val && val.startsWith('#') && val.length === 7) {
        watermarkColor.value = val;
      }
    });
  }



  const addVideoCombineSetBtn = document.getElementById('addVideoCombineSetBtn');
  const videoCombineSetRows = document.getElementById('videoCombineSetRows');
  const videoCombineStartText = document.getElementById('videoCombineStartText');
  const videoCombineAmountText = document.getElementById('videoCombineAmountText');
  const videoCombineLoopText = document.getElementById('videoCombineLoopText');
  if (addVideoCombineSetBtn && videoCombineSetRows) {
    addVideoCombineSetBtn.addEventListener('click', () => {
      const startInput = document.getElementById('videoCombineStartText');
      const amountInput = document.getElementById('videoCombineAmountText');
      const loopInput = document.getElementById('videoCombineLoopText');

      const startVal = parseInt(startInput?.value || '', 10);
      const amountVal = parseInt(amountInput?.value || '', 10);
      const loopVal = parseInt(loopInput?.value || '', 10);

      if (Number.isInteger(startVal) && startVal > 0 && Number.isInteger(amountVal) && amountVal > 0 && Number.isInteger(loopVal) && loopVal > 0) {
        let currentStart = startVal;
        const rows = ensureVideoCombineSetRowCount(loopVal);
        for (let i = 0; i < loopVal; i++) {
          const row = rows[i];
          const input = row?.querySelector('.video-combine-set-input');
          if (input) {
            input.value = buildVideoCombineSetValue(currentStart, amountVal);
          }
          currentStart += amountVal;
        }
      } else {
        videoCombineSetRows.appendChild(createVideoCombineSetRow(''));
        refreshVideoCombineSetLabels();
      }
    });
  }

  [videoCombineStartText, videoCombineAmountText, videoCombineLoopText].forEach((input) => {
    if (input) {
      input.addEventListener('input', updateVideoCombineEndNumber);
    }
  });
  updateVideoCombineEndNumber();

  const browseOutputBtn = document.getElementById('browseOutputBtn');
  const videoOutputPathText = document.getElementById('videoOutputPathText');
  if (browseOutputBtn && videoOutputPathText) {
    browseOutputBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          videoOutputPathText.value = res.path;
        }
      } catch (e) {
        showToast(`Failed to browse directory: ${e.message}`, 'error');
      }
    });
  }

  const videoCombineBatchMode = document.getElementById('videoCombineBatchMode');
  const videoCombineSubFoldersText = document.getElementById('videoCombineSubFoldersText');

  if (videoCombineBatchMode) {
    videoCombineBatchMode.addEventListener('change', () => {
      updateCombineBatchUI();
    });
  }
  if (videoCombineSubFoldersText) {
    videoCombineSubFoldersText.addEventListener('input', updateTooltips);
  }

  const browseViewChannelFolderBtn = document.getElementById('browseViewChannelFolderBtn');
  const viewChannelFolderText = document.getElementById('viewChannelFolderText');
  if (browseViewChannelFolderBtn && viewChannelFolderText) {
    browseViewChannelFolderBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          viewChannelFolderText.value = res.path;
          updateTooltips();
        }
      } catch (e) {
        showToast(`Failed to browse directory: ${e.message}`, 'error');
      }
    });
  }

  const browseAudioBtn = document.getElementById('browseAudioBtn');
  const viewChannelAudioPath = document.getElementById('viewChannelAudioPath');

  if (browseAudioBtn && viewChannelAudioPath) {
    browseAudioBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-file?filter_type=audio');
        if (res && res.path) {
          viewChannelAudioPath.value = res.path;
          updateTooltips();
        }
      } catch (e) {
        showToast(`Failed to browse file: ${e.message}`, 'error');
      }
    });
  }

  const verifyAudioBtn = document.getElementById('verifyAudioBtn');
  const verifyAudioResult = document.getElementById('verifyAudioResult');
  if (verifyAudioBtn && viewChannelAudioPath && verifyAudioResult) {
    verifyAudioBtn.addEventListener('click', async () => {
      const path = viewChannelAudioPath.value.trim();
      if (!path) {
        verifyAudioResult.style.display = 'block';
        verifyAudioResult.innerHTML = '<span style="color: #ff6b6b;">กรุณาระบุที่อยู่ไฟล์เพลงก่อนตรวจสอบ</span>';
        return;
      }
      verifyAudioBtn.disabled = true;
      verifyAudioBtn.textContent = 'Verifying...';
      try {
        const res = await jsonFetch(`/api/video/verify-audio?path=${encodeURIComponent(path)}`);
        verifyAudioResult.style.display = 'block';
        if (res.valid) {
          verifyAudioResult.innerHTML = `<span style="color: #4cd137;">✅ พบไฟล์เสียงที่ใช้งานได้</span><br/>
            <strong>Codec:</strong> ${res.codec} <br/>
            <strong>ความยาว:</strong> ${parseFloat(res.duration).toFixed(2)} วินาที <br/>
            <strong>ระดับเสียงสูงสุด (Max Vol):</strong> ${res.max_volume}`;
        } else {
          verifyAudioResult.innerHTML = `<span style="color: #ff6b6b;">❌ ไฟล์เสียงมีปัญหา: ${res.error}</span>`;
        }
      } catch (e) {
        verifyAudioResult.style.display = 'block';
        verifyAudioResult.innerHTML = `<span style="color: #ff6b6b;">❌ ตรวจสอบไฟล์ล้มเหลว: ${e.message}</span>`;
      } finally {
        verifyAudioBtn.disabled = false;
        verifyAudioBtn.textContent = 'Verify Audio';
      }
    });
  }

  // Reference Images Folder & Dropdown bindings
  const browseRefImagesDirBtn = document.getElementById('browseRefImagesDirBtn');
  const cfgRefImagesDirInput = document.getElementById('cfg_ref_images_dir');
  const cfgRefImageDropdown = document.getElementById('cfg_ref_image_dropdown');

  if (browseRefImagesDirBtn && cfgRefImagesDirInput) {
    // Reference Mode switching helper
    const btnRefModeLocal = document.getElementById('btnRefModeLocal');
    const btnRefModeProject = document.getElementById('btnRefModeProject');
    const rowRefModeLocal = document.getElementById('rowRefModeLocal');
    const rowRefModeProject = document.getElementById('rowRefModeProject');
    const cfgProjectImagesPathInput = document.getElementById('cfg_project_images_path');

    function setReferenceImagesMode(mode, triggerScan = true) {
      localStorage.setItem('flowkit_ref_mode', mode);

      if (mode === 'local') {
        // Styling active local mode card
        if (btnRefModeLocal) {
          btnRefModeLocal.style.background = 'rgba(141, 166, 255, 0.15)';
          btnRefModeLocal.style.borderColor = '#8da6ff';
          const localText = btnRefModeLocal.querySelector('span:nth-child(2)');
          if (localText) {
            localText.style.color = '#fff';
            localText.style.fontWeight = 'bold';
          }
        }
        if (btnRefModeProject) {
          btnRefModeProject.style.background = 'rgba(0, 0, 0, 0.2)';
          btnRefModeProject.style.borderColor = 'rgba(255,255,255,0.06)';
          const projText = btnRefModeProject.querySelector('span:nth-child(2)');
          if (projText) {
            projText.style.color = 'rgba(255,255,255,0.65)';
            projText.style.fontWeight = '500';
          }
        }

        if (rowRefModeLocal) rowRefModeLocal.style.display = 'flex';
        if (rowRefModeProject) rowRefModeProject.style.display = 'none';

        if (triggerScan && cfgRefImagesDirInput) {
          const path = localStorage.getItem('flowkit_local_images_path') || '';
          cfgRefImagesDirInput.value = path;
          refImagesDirByRound[currentPromptRound] = path;
          scanDirectoryForImages(path);
          saveImagePrompts(true);
        }
      } else {
        // Styling active project mode card
        if (btnRefModeProject) {
          btnRefModeProject.style.background = 'rgba(141, 166, 255, 0.15)';
          btnRefModeProject.style.borderColor = '#8da6ff';
          const projText = btnRefModeProject.querySelector('span:nth-child(2)');
          if (projText) {
            projText.style.color = '#fff';
            projText.style.fontWeight = 'bold';
          }
        }
        if (btnRefModeLocal) {
          btnRefModeLocal.style.background = 'rgba(0, 0, 0, 0.2)';
          btnRefModeLocal.style.borderColor = 'rgba(255,255,255,0.06)';
          const localText = btnRefModeLocal.querySelector('span:nth-child(2)');
          if (localText) {
            localText.style.color = 'rgba(255,255,255,0.65)';
            localText.style.fontWeight = '500';
          }
        }

        if (rowRefModeLocal) rowRefModeLocal.style.display = 'none';
        if (rowRefModeProject) rowRefModeProject.style.display = 'flex';

        if (cfgProjectImagesPathInput && cfgRefImagesDirInput) {
          const projPath = localStorage.getItem('flowkit_project_images_path') || '';
          cfgProjectImagesPathInput.value = projPath;
          cfgRefImagesDirInput.value = projPath;
          if (triggerScan) {
            refImagesDirByRound[currentPromptRound] = projPath;
            scanDirectoryForImages(projPath);
            saveImagePrompts(true);
          }
        }
      }
      renderDropdownOptions();
    }

    if (btnRefModeLocal) {
      btnRefModeLocal.addEventListener('click', () => setReferenceImagesMode('local'));
    }
    if (btnRefModeProject) {
      btnRefModeProject.addEventListener('click', () => setReferenceImagesMode('project'));
    }

    // Set initial mode
    const initialMode = localStorage.getItem('flowkit_ref_mode') || 'local';
    setReferenceImagesMode(initialMode, false);

    browseRefImagesDirBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          cfgRefImagesDirInput.value = res.path;
          localStorage.setItem('flowkit_local_images_path', res.path);
          refImagesDirByRound[currentPromptRound] = res.path;
          scanDirectoryForImages(res.path);
          saveImagePrompts(true);
        }
      } catch (e) {
        showToast(`Failed to browse directory: ${e.message}`, 'error');
      }
    });

    const browseProjectImagesPathBtn = document.getElementById('browseProjectImagesPathBtn');
    if (browseProjectImagesPathBtn && cfgProjectImagesPathInput) {
      cfgProjectImagesPathInput.value = localStorage.getItem('flowkit_project_images_path') || '';

      browseProjectImagesPathBtn.addEventListener('click', async () => {
        try {
          const res = await jsonFetch('/api/utils/browse-directory');
          if (res.ok && res.path) {
            cfgProjectImagesPathInput.value = res.path;
            localStorage.setItem('flowkit_project_images_path', res.path);
            if (cfgRefImagesDirInput) {
              cfgRefImagesDirInput.value = res.path;
            }
            refImagesDirByRound[currentPromptRound] = res.path;
            scanDirectoryForImages(res.path);
            saveImagePrompts(true);
            showToast('บันทึกที่อยู่รูปภาพของโปรเจกต์เรียบร้อย!', 'success');
          }
        } catch (e) {
          showToast(`Failed to browse directory: ${e.message}`, 'error');
        }
      });

      cfgProjectImagesPathInput.addEventListener('input', (e) => {
        const path = e.target.value.trim();
        localStorage.setItem('flowkit_project_images_path', path);
        if (cfgRefImagesDirInput) {
          cfgRefImagesDirInput.value = path;
        }
        refImagesDirByRound[currentPromptRound] = path;
        scanDirectoryForImages(path);
        saveImagePrompts(true);
      });
    }

    const setRefImagesDirForAllBtn = document.getElementById('setRefImagesDirForAllBtn');
    if (setRefImagesDirForAllBtn) {
      setRefImagesDirForAllBtn.addEventListener('click', () => {
        const path = cfgRefImagesDirInput.value.trim();
        if (!path) {
          showToast('กรุณาระบุหรือเลือกโฟลเดอร์ภาพอ้างอิงก่อน', 'error');
          return;
        }
        const currentRefs = refImagesByRound[currentPromptRound] || ["", "", "", "", "", "", ""];
        for (let r = 1; r <= getImageGenMaxRound(); r++) {
          refImagesDirByRound[r] = path;
          refImagesByRound[r] = [...currentRefs];
        }
        scanDirectoryForImages(path);
        saveImagePrompts(true);
        showToast('ตั้งค่าโฟลเดอร์และรูปภาพอ้างอิงให้กับทุก Round เรียบร้อยแล้ว', 'success');
      });
    }

    const setProjectImagesDirForAllBtn = document.getElementById('setProjectImagesDirForAllBtn');
    if (setProjectImagesDirForAllBtn) {
      setProjectImagesDirForAllBtn.addEventListener('click', () => {
        const path = cfgProjectImagesPathInput.value.trim();
        if (!path) {
          showToast('กรุณาระบุหรือเลือกโฟลเดอร์ Project Images ก่อน', 'error');
          return;
        }
        if (cfgRefImagesDirInput) {
          cfgRefImagesDirInput.value = path;
        }
        const currentRefs = refImagesByRound[currentPromptRound] || ["", "", "", "", "", "", ""];
        for (let r = 1; r <= getImageGenMaxRound(); r++) {
          refImagesDirByRound[r] = path;
          refImagesByRound[r] = [...currentRefs];
        }
        scanDirectoryForImages(path);
        saveImagePrompts(true);
        showToast('ตั้งค่าโฟลเดอร์ Project Images ให้กับทุก Round เรียบร้อยแล้ว', 'success');
      });
    }

    const handleDirChange = () => {
      const path = cfgRefImagesDirInput.value.trim();
      refImagesDirByRound[currentPromptRound] = path;
      const activeMode = localStorage.getItem('flowkit_ref_mode') || 'local';
      if (activeMode === 'local') {
        localStorage.setItem('flowkit_local_images_path', path);
      }
      scanDirectoryForImages(path);
      saveImagePrompts(true);
    };
    cfgRefImagesDirInput.addEventListener('input', handleDirChange);
    cfgRefImagesDirInput.addEventListener('change', handleDirChange);
  }

  if (cfgRefImageDropdown) {
    cfgRefImageDropdown.addEventListener('change', () => {
      const selectedPath = cfgRefImageDropdown.value;
      if (!selectedPath) return;

      const currentRefs = (refImagesByRound[currentPromptRound] || []).filter(Boolean);
      if (currentRefs.length >= 7) {
        showToast('คุณสามารถแนบรูปภาพอ้างอิงได้สูงสุด 7 รูปเท่านั้น', 'error');
        cfgRefImageDropdown.value = '';
        return;
      }

      currentRefs.push(selectedPath);
      // Pad to length of 7 with empty strings
      while (currentRefs.length < 7) {
        currentRefs.push("");
      }
      refImagesByRound[currentPromptRound] = currentRefs;
      renderSelectedRefImagesList();
      renderDropdownOptions();
      cfgRefImageDropdown.value = ''; // Reset dropdown to placeholder
      saveImagePrompts(true);
    });
  }


  // Drama config listeners
  const browseLakornPathBtn = document.getElementById('browseLakornPathBtn');
  const cfgLakornPathInput = document.getElementById('cfg_lakorn_path');
  const setLakornPathDefaultBtn = document.getElementById('setLakornPathDefaultBtn');
  const lakornTonInput = document.getElementById('cfg_lakorn_ton');
  const lakornEpInput = document.getElementById('cfg_lakorn_ep');
  const btnImportLakornAuto = document.getElementById('btnImportLakornAuto');

  if (cfgLakornPathInput) {
    cfgLakornPathInput.addEventListener('input', (e) => {
      jsonFetch('/api/config/set-default', {
        method: 'POST',
        body: JSON.stringify({ key: 'lakorn_path', value: e.target.value.trim() })
      }).catch(err => console.error('Failed to save lakorn_path:', err));
    });
  }

  if (browseLakornPathBtn && cfgLakornPathInput) {
    browseLakornPathBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          cfgLakornPathInput.value = res.path;
          cfgLakornPathInput.dispatchEvent(new Event('input'));
        }
      } catch (e) {
        showToast(`Failed to browse directory: ${e.message}`, 'error');
      }
    });
  }

  if (setLakornPathDefaultBtn && cfgLakornPathInput) {
    setLakornPathDefaultBtn.addEventListener('click', async () => {
      const path = cfgLakornPathInput.value.trim();
      try {
        const res = await jsonFetch('/api/config/set-default', {
          method: 'POST',
          body: JSON.stringify({ key: 'lakorn_path', value: path })
        });
        if (res.ok) {
          showToast('ตั้งค่า ละคร Path เป็นค่าเริ่มต้นเรียบร้อยแล้ว', 'success');
        }
      } catch (e) {
        showToast(`Failed to set default ละคร Path: ${e.message}`, 'error');
      }
    });
  }

  if (lakornTonInput) {
    lakornTonInput.addEventListener('input', (e) => {
      let val = e.target.value;
      val = val.replace(/[^a-zA-Z0-9\s._-]/g, '');
      e.target.value = val;
      jsonFetch('/api/config/set-default', {
        method: 'POST',
        body: JSON.stringify({ key: 'lakorn_ton', value: val })
      }).catch(err => console.error('Failed to save lakorn_ton:', err));
    });
  }

  if (lakornEpInput) {
    lakornEpInput.addEventListener('input', (e) => {
      let val = e.target.value;
      val = val.replace(/[^a-zA-Z0-9\s._-]/g, '');
      e.target.value = val;
      jsonFetch('/api/config/set-default', {
        method: 'POST',
        body: JSON.stringify({ key: 'lakorn_ep', value: val })
      }).catch(err => console.error('Failed to save lakorn_ep:', err));
    });
  }

  if (btnImportLakornAuto) {
    btnImportLakornAuto.addEventListener('click', async () => {
      const path = cfgLakornPathInput?.value.trim();
      const tonVal = lakornTonInput?.value.trim();
      const epVal = lakornEpInput?.value.trim();
      
      if (!path) {
        showToast('กรุณาระบุหรือเลือก ละคร Path ก่อน', 'error');
        if (cfgLakornPathInput) cfgLakornPathInput.focus();
        return;
      }
      if (!tonVal) {
        showToast('กรุณาระบุตอนของละครก่อน (เช่น 1)', 'error');
        if (lakornTonInput) lakornTonInput.focus();
        return;
      }
      if (!epVal) {
        showToast('กรุณาระบุ EP ของละครก่อน (เช่น 2)', 'error');
        if (lakornEpInput) lakornEpInput.focus();
        return;
      }

      // Reset all image generation data structures and UI first
      promptsByRound = {};
      statusesByRound = {};
      refImagesByRound = {};
      refImagesDirByRound = {};
      
      const list = document.getElementById('imagePromptList');
      if (list) list.innerHTML = '';
      
      const dirInput = document.getElementById('cfg_ref_images_dir');
      if (dirInput) dirInput.value = '';

      renderImagePromptsForRound(currentPromptRound);
      renderSelectedRefImagesList();
      renderDropdownOptions();
      
      await saveImagePrompts(true);

      btnImportLakornAuto.disabled = true;
      const btnText = btnImportLakornAuto.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'กำลังนำเข้า...';
      else btnImportLakornAuto.textContent = 'กำลังนำเข้า...';

      try {
        writeConsoleLine(`Drama Import: Starting auto import for Episode folder ${tonVal}, EP ${epVal} from path: ${path}...`, 'info', 'imageConsole');
        const res = await jsonFetch('/api/utils/import-lakorn-auto', {
          method: 'POST',
          body: JSON.stringify({
            lakorn_path: path,
            ton_num: tonVal,
            ep_num: epVal
          })
        });

        if (res && res.ok) {
          // Normalize string keys from JSON response to integer keys
          promptsByRound = {};
          refImagesByRound = {};
          if (res.prompts_by_round) {
            for (const key in res.prompts_by_round) {
              promptsByRound[parseInt(key, 10)] = res.prompts_by_round[key];
            }
          }
          if (res.ref_images_by_round) {
            for (const key in res.ref_images_by_round) {
              refImagesByRound[parseInt(key, 10)] = res.ref_images_by_round[key];
            }
          }

          // Reset current active round to 1 on import for consistency
          currentPromptRound = 1;

          const maxRounds = getImageGenMaxRound();
          for (let r = 1; r <= maxRounds; r++) {
            initImageGenRound(r);
          }
          const defaultActiveRounds = 'all';
          localStorage.setItem('imageGenActiveRoundsInput', defaultActiveRounds);
          const activeRoundsInput = document.getElementById('activeRoundsInput');
          if (activeRoundsInput) {
            activeRoundsInput.value = defaultActiveRounds;
          }

          if (res.ref_images_dir) {
            // Update refImagesDirByRound for all rounds
            for (let r = 1; r <= maxRounds; r++) {
              refImagesDirByRound[r] = res.ref_images_dir;
            }
            // Update the UI field
            const dirInput = document.getElementById('cfg_ref_images_dir');
            if (dirInput) {
              dirInput.value = res.ref_images_dir;
            }
            // Scan the directory so the dropdown gets populated
            await scanDirectoryForImages(res.ref_images_dir);
          }

          renderImageGenTabs();
          renderImagePromptsForRound(currentPromptRound);
          renderSelectedRefImagesList();
          renderDropdownOptions();
          
          await saveImagePrompts(true);

          writeConsoleLine(`Drama Import Success: ${res.message}`, 'success', 'imageConsole');
          showToast(res.message, 'success');
        } else {
          showToast(res.detail || 'การนำเข้าข้อมูลล้มเหลว', 'error');
        }
      } catch (err) {
        writeConsoleLine(`Drama Import Error: ${err.message}`, 'error', 'imageConsole');
        showToast(`เกิดข้อผิดพลาด: ${err.message}`, 'error');
      } finally {
        btnImportLakornAuto.disabled = false;
        const btnText = btnImportLakornAuto.querySelector('.btn-text');
        if (btnText) btnText.textContent = '📥 เพิ่มข้อมูลละคร Auto';
        else btnImportLakornAuto.textContent = '📥 เพิ่มข้อมูลละคร Auto';
      }
    });
  }


  // Initialize tabs
  renderImageGenTabs();

  const runMultiRoundGeneration = async (target, btn) => {
    btn.classList.add('loading');
    btn.disabled = true;
    commitCurrentRoundFromDOM();

    shouldStopGeneration = false;
    const stopGenerationBtn = document.getElementById('btn_stop_generation');
    if (stopGenerationBtn) {
      stopGenerationBtn.style.display = 'block';
      stopGenerationBtn.disabled = false;
      const btnText = stopGenerationBtn.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'Force Stop Generation';
      else stopGenerationBtn.textContent = 'Force Stop Generation';
    }

    writeConsoleLine(`Bulk Generation: Starting multi-round generation on ${target === 'gemini' ? 'Gemini' : 'ChatGPT'}...`, 'system', 'imageConsole');

    let hasProcessedAnyRound = false;

    const activeRounds = getActiveRounds();
    for (let r = 1; r <= getImageGenMaxRound(); r++) {
      if (shouldStopGeneration) {
        break;
      }
      const isRoundActive = activeRounds.has(r);
      if (!isRoundActive) {
        writeConsoleLine(`Round ${r}: Skip processing (Round is inactive/disabled).`, 'info', 'imageConsole');
        continue;
      }
      const tabBtn = document.querySelector(`.prompt-tab-btn[data-round="${r}"]`);
      let waitSeconds = 0;
      if (hasProcessedAnyRound) {
        const intervalInput = document.getElementById('checkIntervalInput');
        const intervalVal = (intervalInput && intervalInput.value) ? parseInt(intervalInput.value, 10) : 60;
        waitSeconds = intervalVal;
        writeConsoleLine(`Cooldown: Round transition delay will be ${waitSeconds} seconds...`, 'system', 'imageConsole');
        
        const tracker = document.getElementById('cooldownTracker');
        const rSpan = document.getElementById('cooldownRound');
        const tSpan = document.getElementById('cooldownTime');
        if (tracker) {
          tracker.style.display = 'block';
          if (rSpan) rSpan.textContent = `${r} (Interval รอบที่ ${r - 1} - Preparing)`;
        }

        // Wait 5 seconds first
        writeConsoleLine(`Cooldown: Waiting 5 seconds after previous round before preparing Round ${r}...`, 'info', 'imageConsole');
        for (let s = 5; s > 0; s--) {
          if (shouldStopGeneration) break;
          // if (tSpan) tSpan.textContent = `${s} วินาที`; -- DO NOT OVERWRITE COOLDOWN TIMER
          await new Promise(res => setTimeout(res, 1000));
        }
        if (shouldStopGeneration) break;
      }

      if (tabBtn) tabBtn.click();

      // Check if there are active prompts in this round
      const activePrompts = (promptsByRound[r] || []).map(p => p.trim()).filter(Boolean);
      if (activePrompts.length === 0) {
        writeConsoleLine(`Round ${r}: No active prompts found. Skipping...`, 'info', 'imageConsole');
        continue;
      }

      // Gather reference images for this round
      const currentRefs = refImagesByRound[r] || ["", "", "", "", "", "", ""];
      const refImg1 = currentRefs[0] || '';
      const refImg2 = currentRefs[1] || '';
      const refImg3 = currentRefs[2] || '';
      const refImg4 = currentRefs[3] || '';
      const refImg5 = currentRefs[4] || '';
      const refImg6 = currentRefs[5] || '';
      const refImg7 = currentRefs[6] || '';

      writeConsoleLine(`Round ${r}: Starting loop over ${activePrompts.length} prompts...`, 'system', 'imageConsole');
      const rows = Array.from(document.querySelectorAll('#imagePromptList .prompt-row'));
      rows.forEach(row => updateRowStatus(row, 'Not start'));

      let isFirstPrompt = true;
      for (let i = 0; i < rows.length; i++) {
        if (shouldStopGeneration) {
          break;
        }
        const row = rows[i];
        const p = row.querySelector('.image-prompt-input').value.trim();
        if (!p) continue;

        const endpoint = target === 'gemini' ? '/api/step/3' : '/api/step/3-chatgpt';
        const basePayload = { 
          prompt: p, 
          reference_image: refImg1,
          reference_image_2: refImg2,
          reference_image_3: refImg3,
          reference_image_4: refImg4,
          reference_image_5: refImg5,
          reference_image_6: refImg6,
          reference_image_7: refImg7
        };
        if (target === 'chatgpt') {
          const selectEl = document.getElementById('chatgptChatModeSelect');
          basePayload.chatgpt_chat_mode = selectEl ? selectEl.value : 'new';
          if (isFirstPrompt && chatgptUrl) {
            basePayload.chatgpt_url = chatgptUrl;
          }
        }

        const shouldSplit = false; // Disable frontend split to let backend handle waiting natively

        let success = false;
        if (target === 'flow') {
          writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Generating image on Google Flow API...`, 'info', 'imageConsole');
          updateRowStatus(row, 'Generating...');

          // Reference image settings
          const skipFirstRoundRefs = document.getElementById('flowImageFirstRoundNoRefsCheckbox')?.checked;
          const totalRoundsCount = activeRounds.size;

          let refs = [];
          // Skip first round references ONLY if skipFirstRoundRefs is true AND there are 2 or more active rounds.
          const shouldSkipRefsThisRound = (r === 1 && skipFirstRoundRefs && totalRoundsCount >= 2);

          if (!shouldSkipRefsThisRound) {
            if (refImg1) refs.push(refImg1);
            if (refImg2) refs.push(refImg2);
            if (refImg3) refs.push(refImg3);
            if (refImg4) refs.push(refImg4);
            if (refImg5) refs.push(refImg5);
            if (refImg6) refs.push(refImg6);
            if (refImg7) refs.push(refImg7);
          }

          const flowProj = document.getElementById('cfg_flow_image_project_dropdown')?.value;
          const flowModel = document.getElementById('flowImageModelSelect')?.value || 'GEM_PIX_2';
          const flowQty = parseInt(document.getElementById('flowImageQuantityInput')?.value, 10) || 1;

          const payload = {
            prompt: p,
            project_id: flowProj,
            model_name: flowModel,
            quantity: flowQty,
            reference_images: refs,
            local_path: document.getElementById('cfg_lakorn_path')?.value || '',
            folder_name: `ton_${document.getElementById('cfg_lakorn_ton')?.value || '1'}_ep_${document.getElementById('cfg_lakorn_ep')?.value || '1'}`,
            target_directory: document.getElementById('cfg_ref_images_dir')?.value || '',
            round_num: r,
            prompt_index: i + 1
          };

          try {
            const res = await jsonFetch('/api/flow/generate-image-batch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });

            if (res && res.success) {
              success = true;
              const mediaList = res.media || [];
              const mediaDetails = mediaList.map(m => `${m.filename} (ID: ${m.media_id.slice(0, 8)})`).join(', ');
              writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Flow OK: ${mediaDetails}`, 'success', 'imageConsole');
            } else {
              throw new Error(res.message || 'การสร้างรูปภาพล้มเหลว');
            }
          } catch (err) {
            writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Flow API Error: ${err.message}`, 'error', 'imageConsole');
          }
        } else {
          writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Sending prompt: "${p}"`, 'info', 'imageConsole');
          updateRowStatus(row, 'Generating...');
          success = await executeStep(endpoint, basePayload, null, 'imageConsole');

          // Start frontend cooldown tracker on successful submit
          if (success && target === 'chatgpt') {
            const firstWaitInput = document.getElementById('firstTimeWaitingInput');
            const intervalInput = document.getElementById('checkIntervalInput');
            const maxChecksInput = document.getElementById('maxChecksInput');

            const firstWait = firstWaitInput ? parseInt(firstWaitInput.value, 10) || 60 : 60;
            const interval = intervalInput ? parseInt(intervalInput.value, 10) || 30 : 30;
            const maxChecks = maxChecksInput ? parseInt(maxChecksInput.value, 10) || 3 : 3;

            startFrontendCooldown(firstWait, interval, maxChecks);
          }
        }

        if (success) {
          isFirstPrompt = false;
          updateRowStatus(row, 'Done');
          writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Completed successfully!`, 'success', 'imageConsole');
          await saveImagePrompts(true);
        } else {
          updateRowStatus(row, 'Error');
          writeConsoleLine(`[Round ${r} - ${i + 1}/${activePrompts.length}] Generation failed! Stopping bulk loop.`, 'error', 'imageConsole');
          await saveImagePrompts(true);
          shouldStopGeneration = true;
          break;
        }

        // Simulate human behavior: delay randomly between 3 and 15 seconds before the next prompt inside same round (Gemini only)
        if (target === 'gemini' && i < rows.length - 1) {
          const randomDelay = Math.floor(Math.random() * (15 - 3 + 1)) + 3;
          writeConsoleLine(`Human simulation: Waiting ${randomDelay} seconds before the next prompt...`, 'info', 'imageConsole');
          for (let s = randomDelay; s > 0; s--) {
            if (shouldStopGeneration) break;
            await new Promise(res => setTimeout(res, 1000));
          }
          if (shouldStopGeneration) break;
        }
      }
      writeConsoleLine(`Round ${r}: Completed all loop operations!`, 'success', 'imageConsole');
      hasProcessedAnyRound = true;
    }

    if (shouldStopGeneration) {
      const isError = Array.from(document.querySelectorAll('#imagePromptList .prompt-row .status-badge')).some(badge => badge.textContent.trim().toLowerCase().includes('error'));
      if (isError) {
        writeConsoleLine('Bulk Generation: Aborted due to step error.', 'error', 'imageConsole');
      } else {
        writeConsoleLine('Bulk Generation: Stopped by user via Force Stop.', 'error', 'imageConsole');
      }
    } else {
      writeConsoleLine('Bulk Generation: Completed all rounds successfully!', 'success', 'imageConsole');
    }
    stopFrontendCooldown();
    if (stopGenerationBtn) stopGenerationBtn.style.display = 'none';
    btn.classList.remove('loading');
    btn.disabled = false;
    const firstTabBtn = document.querySelector(`.prompt-tab-btn[data-round="1"]`);
    if (firstTabBtn) firstTabBtn.click();
  };

  // Step 2 Gemini (Bulk loop)
  document.getElementById('btn_step3_gemini').addEventListener('click', async (e) => {
    await runMultiRoundGeneration('gemini', e.target);
  });

  // Step 2 ChatGPT (Bulk loop)
  document.getElementById('btn_step3_chatgpt').addEventListener('click', async (e) => {
    await runMultiRoundGeneration('chatgpt', e.target);
  });

  // Step 2 Google Flow (Bulk loop)
  document.getElementById('btn_step3_flow')?.addEventListener('click', async (e) => {
    await runMultiRoundGeneration('flow', e.target);
  });

  // ChatGPT Download Button
  document.getElementById('btn_chatgpt_download').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const btnText = btn.querySelector('.btn-text');
    btn.disabled = true;
    const oldText = btnText ? btnText.textContent : '📥 ดาวน์โหลด';
    if (btnText) btnText.textContent = 'กำลังทำงาน...';
    try {
      writeConsoleLine('ChatGPT Download: Starting image download and rename workflow...', 'system', 'imageConsole');
      const startNumInput = document.getElementById('chatgpt_download_start_num');
      const startNum = startNumInput ? parseInt(startNumInput.value, 10) || 1 : 1;
      
      const res = await jsonFetch('/api/step/4-chatgpt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_num: startNum })
      });
      if (res && res.ok) {
        showToast('ดาวน์โหลดและจัดเก็บรูปภาพ ChatGPT เรียบร้อยแล้ว!', 'success');
        writeConsoleLine('ChatGPT Download: Completed successfully!', 'success', 'imageConsole');
      } else {
        throw new Error(res.message || 'ดาวน์โหลดล้มเหลว');
      }
    } catch (err) {
      showToast(`ดาวน์โหลดล้มเหลว: ${err.message}`, 'error');
      writeConsoleLine(`ChatGPT Download Error: ${err.message}`, 'error', 'imageConsole');
    } finally {
      btn.disabled = false;
      if (btnText) btnText.textContent = oldText;
    }
  });

}

// Parse batch import file content (TXT only, newline separated)
function parseImportedPrompts(text) {
  return text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
}

function initFileImports() {
  const setupImport = (inputId, listId, rowCreator, saveFunc, msgId, isImageTab = false) => {
    const input = document.getElementById(inputId);
    if (!input) return;

    input.addEventListener('change', async (event) => {
      const files = event.target.files;
      if (!files || files.length === 0) return;

      const list = document.getElementById(listId);
      if (!list) return;

      if (isImageTab) {
        // Read multiple files (.txt, .md)
        const filePromises = Array.from(files).map(file => {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = () => reject(new Error(`Error reading file ${file.name}`));
            reader.readAsText(file);
          });
        });

        try {
          const contents = await Promise.all(filePromises);
          const validPrompts = contents.map(c => c.trim()).filter(Boolean);

          if (validPrompts.length === 0) {
            showToast('No valid prompts found in selected files.', 'error');
            input.value = '';
            return;
          }

          // Clear existing empty prompts
          const inputSelector = listId === 'videoPromptList' ? '.video-prompt-input' : '.image-prompt-input';
          const currentInputs = list.querySelectorAll(inputSelector);
          const allEmpty = Array.from(currentInputs).every(inp => inp.value.trim() === '');
          if (allEmpty) {
            list.innerHTML = '';
            // If it's video and we cleared it, also clear the in-memory array
            if (listId === 'videoPromptList') {
              videoPromptsByRound[currentVideoPromptRound] = [];
              if (videoStatusesByRound[currentVideoPromptRound]) {
                videoStatusesByRound[currentVideoPromptRound] = [];
              }
            }
          }

          // Add each file content as one prompt row
          validPrompts.forEach(p => {
            list.appendChild(rowCreator(p));
          });

          if (listId === 'videoPromptList') {
            updateVideoPromptsBadge();
          } else {
            updateImageGenButtonsState();
          }
          await saveFunc();

          showToast(`Imported ${validPrompts.length} prompts successfully!`, 'success');
        } catch (err) {
          showToast(err.message || 'Error reading the files.', 'error');
        } finally {
          input.value = '';
        }
      } else {
        // Original behavior for dispatcher prompts (single file, line-by-line)
        const file = files[0];
        const reader = new FileReader();
        reader.onload = async (e) => {
          const text = e.target.result;
          const prompts = parseImportedPrompts(text);

          if (prompts.length === 0) {
            showToast('No valid prompts found in the file.', 'error');
            input.value = '';
            return;
          }

          // Clear existing empty prompts
          const currentInputs = list.querySelectorAll('.prompt-input');
          const allEmpty = Array.from(currentInputs).every(inp => inp.value.trim() === '');
          if (allEmpty) {
            list.innerHTML = '';
          }

          prompts.forEach(p => {
            list.appendChild(rowCreator(p));
          });

          await saveFunc();

          showToast(`Imported ${prompts.length} prompts successfully!`, 'success');
          input.value = '';
        };

        reader.onerror = () => {
          showToast('Error reading the file.', 'error');
          input.value = '';
        };

        reader.readAsText(file);
      }
    });
  };

  setupImport('importImagePromptsFile', 'imagePromptList', imagePromptRowTemplate, saveImagePrompts, 'imagePromptMsg', true);
  setupImport('importVideoPromptsFile', 'videoPromptList', videoPromptRowTemplate, saveVideoPrompts, 'videoPromptMsg', true);

  const importCharBatchFile = document.getElementById('importCharBatchFile');
  if (importCharBatchFile) {
    importCharBatchFile.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      const file = files[0];
      
      const dirInput = document.getElementById('cfg_ref_images_dir');
      const dirPath = dirInput ? dirInput.value.trim() : '';
      if (!dirPath) {
        showToast('กรุณาระบุหรือเลือก Reference Images Folder ก่อนทำการ Import Batch', 'error');
        importCharBatchFile.value = '';
        if (dirInput) dirInput.focus();
        return;
      }

      const reader = new FileReader();
      reader.onload = async (evt) => {
        const text = evt.target.result;
        const lines = text.split(/\r?\n/);
        
        try {
          const res = await jsonFetch(`/api/utils/list-images?dir_path=${encodeURIComponent(dirPath)}`);
          if (!res || !Array.isArray(res.images)) {
            showToast('ไม่สามารถสแกนหาไฟล์รูปภาพในโฟลเดอร์ดังกล่าวได้', 'error');
            importCharBatchFile.value = '';
            return;
          }
          
          const images = res.images;
          const importedNames = [];
          lines.forEach(line => {
            let cleaned = line.trim();
            if (!cleaned) return;
            // Clean markdown bullet points
            cleaned = cleaned.replace(/^[\s\-\*\+\d\.\#]+/, '').trim();
            // Handle markdown link brackets: e.g. [Character Name](...)
            const bracketMatch = cleaned.match(/\[([^\]]+)\]/);
            if (bracketMatch) {
              cleaned = bracketMatch[1].trim();
            }
            if (cleaned) {
              importedNames.push(cleaned);
            }
          });

          if (importedNames.length === 0) {
            showToast('ไม่พบรายชื่อในไฟล์ที่อิมพอร์ตเข้ามา', 'error');
            importCharBatchFile.value = '';
            return;
          }

          const matchedPaths = [];
          importedNames.forEach(name => {
            const nameLower = name.toLowerCase();
            let matchedImage = images.find(img => img.name.toLowerCase() === nameLower);
            if (!matchedImage) {
              matchedImage = images.find(img => {
                const dotIdx = img.name.lastIndexOf('.');
                const baseName = dotIdx !== -1 ? img.name.substring(0, dotIdx) : img.name;
                return baseName.toLowerCase() === nameLower;
              });
            }
            if (matchedImage) {
              matchedPaths.push(matchedImage.path);
            }
          });

          if (matchedPaths.length === 0) {
            showToast('ไม่พบไฟล์รูปภาพที่ตรงกับรายชื่อใดๆ ในไฟล์ที่อิมพอร์ตเลย', 'error');
            importCharBatchFile.value = '';
            return;
          }

          // Replace/add current round reference images list (up to 7)
          const currentRefs = [];
          for (let i = 0; i < Math.min(matchedPaths.length, 7); i++) {
            currentRefs.push(matchedPaths[i]);
          }
          while (currentRefs.length < 7) {
            currentRefs.push("");
          }
          refImagesByRound[currentPromptRound] = currentRefs;
          
          renderSelectedRefImagesList();
          renderDropdownOptions();
          saveImagePrompts(true);
          
          showToast(`อิมพอร์ตรายชื่อสำเร็จ! แมตช์รูปภาพได้ทั้งหมด ${matchedPaths.length} รูป (แนบเข้าลิสต์ ${Math.min(matchedPaths.length, 7)} รูป)`, 'success');
        } catch (err) {
          showToast(`เกิดข้อผิดพลาดในการนำเข้า: ${err.message}`, 'error');
        } finally {
          importCharBatchFile.value = '';
        }
      };
      
      reader.onerror = () => {
        showToast('เกิดข้อผิดพลาดในการอ่านไฟล์นำเข้า', 'error');
        importCharBatchFile.value = '';
      };
      
      reader.readAsText(file);
    });
  }

  const importGenerationPromptsBatchFile = document.getElementById('importGenerationPromptsBatchFile');
  if (importGenerationPromptsBatchFile) {
    importGenerationPromptsBatchFile.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;

      const remainingRounds = 10 - currentPromptRound + 1;
      if (files.length > remainingRounds) {
        showToast(`ไม่สามารถนำเข้าได้ เนื่องจากจำนวนไฟล์ (${files.length} ไฟล์) เกินจำนวน Round ที่เหลืออยู่ (เหลือ ${remainingRounds} Round ตั้งแต่ Round ${currentPromptRound} ถึง 10)`, 'error');
        importGenerationPromptsBatchFile.value = '';
        return;
      }

      // Overwrite confirmation is implicit as we replace target rounds
      commitCurrentRoundFromDOM();

      const filePromises = Array.from(files).map(file => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const text = evt.target.result;
            const prompts = [text.trim()].filter(Boolean);
            resolve({ filename: file.name, prompts });
          };
          reader.onerror = () => reject(new Error(`Failed to read file ${file.name}`));
          reader.readAsText(file);
        });
      });

      try {
        const results = await Promise.all(filePromises);
        
        results.forEach((res, index) => {
          const targetRound = currentPromptRound + index;
          promptsByRound[targetRound] = res.prompts;
          statusesByRound[targetRound] = res.prompts.map(p => ({ text: p, status: 'Not start' }));
          initImageGenRound(targetRound);
        });

        const maxRounds = getImageGenMaxRound();
        const activeRoundsInput = document.getElementById('activeRoundsInput');
        if (activeRoundsInput) {
          activeRoundsInput.value = 'all';
          localStorage.setItem('imageGenActiveRoundsInput', 'all');
        }

        // Re-render the active round and tabs
        renderImagePromptsForRound(currentPromptRound);
        renderImageGenTabs();
        await saveImagePrompts(true);

        showToast(`นำเข้าพรอพต์สำเร็จทั้งหมด ${results.length} รอบ!`, 'success');
      } catch (err) {
        showToast(`เกิดข้อผิดพลาดในการนำเข้า: ${err.message}`, 'error');
      } finally {
        importGenerationPromptsBatchFile.value = '';
      }
    });
  }

  const importVideoPromptsBatchFile = document.getElementById('importVideoPromptsBatchFile');
  if (importVideoPromptsBatchFile) {
    importVideoPromptsBatchFile.addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;

      const remainingRounds = 10 - currentVideoPromptRound + 1;
      if (files.length > remainingRounds) {
        showToast(`ไม่สามารถนำเข้าได้ เนื่องจากจำนวนไฟล์ (${files.length} ไฟล์) เกินจำนวน Round ที่เหลืออยู่ (เหลือ ${remainingRounds} Round ตั้งแต่ Round ${currentVideoPromptRound} ถึง 10)`, 'error');
        importVideoPromptsBatchFile.value = '';
        return;
      }

      commitCurrentVideoRoundFromDOM();

      const filePromises = Array.from(files).map(file => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const text = evt.target.result;
            const prompts = [text.trim()].filter(Boolean);
            resolve({ filename: file.name, prompts });
          };
          reader.onerror = () => reject(new Error(`Failed to read file ${file.name}`));
          reader.readAsText(file);
        });
      });

      try {
        const results = await Promise.all(filePromises);
        
        results.forEach((res, index) => {
          const targetRound = currentVideoPromptRound + index;
          videoPromptsByRound[targetRound] = res.prompts;
          videoStatusesByRound[targetRound] = res.prompts.map(() => 'Idle');
          initVideoGenRound(targetRound);
        });

        // Update video active rounds input & dropdown selection
        const maxVideoRounds = getVideoGenMaxRound();
        const videoActiveRoundsInput = document.getElementById('videoActiveRoundsInput');
        if (videoActiveRoundsInput) {
          videoActiveRoundsInput.value = `1-${maxVideoRounds}`;
          localStorage.setItem('videoGenActiveRoundsInput', `1-${maxVideoRounds}`);
        }

        // Re-render the active round and tabs
        renderVideoPromptsForRound(currentVideoPromptRound);
        renderVideoGenTabs();
        renderVideoActiveRoundsDropdown();
        await saveVideoPrompts(true);

        showToast(`นำเข้าพรอพต์สำเร็จทั้งหมด ${results.length} รอบ!`, 'success');
      } catch (err) {
        showToast(`เกิดข้อผิดพลาดในการนำเข้า: ${err.message}`, 'error');
      } finally {
        importVideoPromptsBatchFile.value = '';
      }
    });
  }

  // Duplicate resetAllRoundsBtn listener removed

  const activeRoundsInput = document.getElementById('activeRoundsInput');
  if (activeRoundsInput) {
    activeRoundsInput.addEventListener('change', () => {
      saveImageGenActiveState();
      saveImagePrompts(true);
    });
  }
}

let videoPromptsByRound = {};
let videoStatusesByRound = {};
let currentVideoPromptRound = 1;
function getVideoGenMaxRound() {
  const keys = Object.keys(videoPromptsByRound).map(Number).filter(n => !isNaN(n));
  return keys.length > 0 ? Math.max(...keys) : 1;
}

function initVideoGenRound(r) {
  if (!videoPromptsByRound[r]) videoPromptsByRound[r] = [];
  if (!videoStatusesByRound[r]) videoStatusesByRound[r] = [];
}

function renderVideoGenTabs() {
  const container = document.getElementById('videoPromptTabsContainer');
  if (!container) return;
  
  const maxRounds = getVideoGenMaxRound();
  let html = '';
  
  let activeState = {};
  try {
    const saved = localStorage.getItem('videoGenActiveRoundsState');
    if (saved) activeState = JSON.parse(saved);
  } catch (e) {}

  for (let r = 1; r <= maxRounds; r++) {
    const isCurrent = r === currentVideoPromptRound;
    const activeClass = isCurrent ? 'active' : '';
    const bg = isCurrent ? 'rgba(255,255,255,0.05)' : 'transparent';
    const color = isCurrent ? '#fff' : 'rgba(255,255,255,0.6)';
    const border = isCurrent ? '1px solid rgba(255,255,255,0.15)' : '1px solid rgba(255,255,255,0.1)';
    const fw = isCurrent ? 'bold' : 'normal';

    html += `
      <button class="video-prompt-tab-btn ${activeClass}" data-round="${r}" style="display: inline-flex; align-items: center; justify-content: center; padding: 4px 10px; font-size: 0.8rem; border-radius: 8px; border: ${border}; background: ${bg}; color: ${color}; cursor: pointer; white-space: nowrap; height: 35px; font-weight: ${fw}; flex-shrink: 0; min-width: 45px;">
        R${r}
      </button>
    `;
  }
  container.innerHTML = html;

  container.querySelectorAll('.video-prompt-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      if (e.target.tagName.toLowerCase() === 'input') return;
      currentVideoPromptRound = parseInt(btn.dataset.round);
      renderVideoGenTabs();
      renderVideoPromptsForRound(currentVideoPromptRound);
    });
  });


}

function renderVideoActiveRoundsDropdown() {
  const container = document.getElementById('videoActiveRoundsCheckboxes');
  if (!container) return;
  const maxRounds = getVideoGenMaxRound();
  let html = '';
  
  let activeState = {};
  try {
    const saved = localStorage.getItem('videoGenActiveRoundsState');
    if (saved) activeState = JSON.parse(saved);
  } catch (e) {}

  for (let r = 1; r <= maxRounds; r++) {
    const isActive = activeState[r] !== false;
    html += `
      <label style="display: flex; align-items: center; width: 100%; font-size: 0.85rem; cursor: pointer; color: #fff; padding: 6px 4px; border-radius: 4px; transition: background 0.2s; box-sizing: border-box;" onmouseover="this.style.background='rgba(255,255,255,0.05)'" onmouseout="this.style.background='transparent'">
        <div style="flex: 0 0 10%; display: flex; justify-content: flex-start; align-items: center;">
          <input type="checkbox" class="video-dropdown-round-cb" data-round="${r}" ${isActive ? 'checked' : ''} style="margin: 0; cursor: pointer;" />
        </div>
        <div style="flex: 0 0 90%; user-select: none;">Round ${r}</div>
      </label>
    `;
  }
  container.innerHTML = html;

  container.querySelectorAll('.video-dropdown-round-cb').forEach(cb => {
    cb.addEventListener('change', () => {
      const r = parseInt(cb.dataset.round);
      activeState[r] = cb.checked;
      localStorage.setItem('videoGenActiveRoundsState', JSON.stringify(activeState));
      

      saveVideoPrompts(true);
    });
  });
}

let shouldStopVideoGeneration = false;
let videoCooldownInterval = null;
let isScanningRetry = false;

async function loadVideoPrompts() {
  try {
    const config = await jsonFetch('/api/config');
    loadFlowVideoPresets(config.flow_video_presets);
    loadFlowPoPresets(config.flow_po_presets);

    let maxRoundConfig = 1;
    for (const key in config) {
      if (key.startsWith('video_prompts_')) {
        const match = key.match(/^video_prompts_(\d+)$/);
        if (match) {
          const r = parseInt(match[1]);
          if (!isNaN(r)) {
            const arr = config[key];
            if (Array.isArray(arr) && arr.length > 0 && r > maxRoundConfig) {
              maxRoundConfig = r;
            }
          }
        }
      }
    }
    videoPromptsByRound = {};
    videoStatusesByRound = {};
    
    for (let r = 1; r <= maxRoundConfig; r++) {
      initVideoGenRound(r);
      const p_key = r === 1 ? 'video_prompts' : `video_prompts_${r}`;
      const s_key = r === 1 ? 'video_prompt_statuses' : `video_prompt_statuses_${r}`;
      videoPromptsByRound[r] = (config[p_key] || []).map(x => x.trim()).filter(Boolean);
      videoStatusesByRound[r] = config[s_key] || [];
    }
    
    // We don't restore checked state from config anymore; we use localStorage like ImageGen
    
    const flowPath = document.getElementById('cfg_google_flow_path');
    if (flowPath) flowPath.value = config.google_flow_path || '';

    const flowEmail = document.getElementById('cfg_google_flow_email');
    if (flowEmail) flowEmail.value = config.google_flow_email || 'dogdadcatmom@gmail.com';

    const flowProjectName = document.getElementById('cfg_google_flow_project_name');
    if (flowProjectName) flowProjectName.value = config.google_flow_project_name || '7-1';

    const autoRetry = document.getElementById('cfg_auto_retry_mode');
    if (autoRetry) autoRetry.checked = !!config.auto_retry_mode;

    const waitSecs = document.getElementById('cfg_video_wait_seconds');
    if (waitSecs) waitSecs.value = config.video_wait_seconds || 60;

    const inputSel = document.getElementById('cfg_video_input_selector');
    if (inputSel) inputSel.value = config.video_input_selector || '';

    const settingsSel = document.getElementById('cfg_video_settings_selector');
    if (settingsSel) settingsSel.value = config.video_settings_selector || '';

    const submitSel = document.getElementById('cfg_video_submit_selector');
    if (submitSel) submitSel.value = config.video_submit_selector || '';

    const lastPresetName = localStorage.getItem('flowVideoLastPreset') || '';
    const lastPoPresetName = localStorage.getItem('flowPoLastPreset') || '';

    if (!window.isFlowKitPathsInitialized) {
      let lakornPathVal = '';
      let lakornTonVal = '';
      let lakornEpVal = '';
      if (lastPresetName && globalFlowVideoPresets[lastPresetName]) {
        const p = globalFlowVideoPresets[lastPresetName];
        lakornPathVal = p.lakorn_path || '';
        lakornTonVal = p.lakorn_ton || '';
        lakornEpVal = p.lakorn_ep || '';
      } else {
        lakornPathVal = config.video_lakorn_path || config.lakorn_path || '';
        lakornTonVal = config.video_lakorn_ton || config.lakorn_ton || '';
        lakornEpVal = config.video_lakorn_ep || config.lakorn_ep || '';
      }

      const lakornPath = document.getElementById('cfg_video_lakorn_path');
      if (lakornPath) lakornPath.value = lakornPathVal;

      const lakornTon = document.getElementById('cfg_video_lakorn_ton');
      if (lakornTon) lakornTon.value = lakornTonVal;

      const lakornEp = document.getElementById('cfg_video_lakorn_ep');
      if (lakornEp) lakornEp.value = lakornEpVal;

      // Flow Kit parallel inputs loading
      const flowLakornPath = document.getElementById('cfg_flow_lakorn_path');
      if (flowLakornPath) flowLakornPath.value = lakornPathVal;

      const flowLakornTon = document.getElementById('cfg_flow_lakorn_ton');
      if (flowLakornTon) flowLakornTon.value = lakornTonVal;

      const flowLakornEp = document.getElementById('cfg_flow_lakorn_ep');
      if (flowLakornEp) flowLakornEp.value = lakornEpVal;

      window.isFlowKitPathsInitialized = true;
    }

    // Prompt Only parallel inputs loading
    const flowPOPromptsPath = document.getElementById('cfg_flow_po_prompts_path');
    if (flowPOPromptsPath) flowPOPromptsPath.value = localStorage.getItem('flowkit_po_default_prompts_path') || '';

    calculateFlowKitPaths();

    // Flow Kit Worker Delay Range loading
    const workerDelayMin = document.getElementById('cfg_flowkit_worker_delay_min');
    if (workerDelayMin) workerDelayMin.value = config.flowkit_worker_delay_min !== undefined ? config.flowkit_worker_delay_min : '10.0';

    const workerDelayMax = document.getElementById('cfg_flowkit_worker_delay_max');
    if (workerDelayMax) workerDelayMax.value = config.flowkit_worker_delay_max !== undefined ? config.flowkit_worker_delay_max : '20.0';

    const poWorkerDelayMin = document.getElementById('cfg_flow_po_worker_delay_min');
    if (poWorkerDelayMin) poWorkerDelayMin.value = config.flowkit_worker_delay_min !== undefined ? config.flowkit_worker_delay_min : '10.0';

    const poWorkerDelayMax = document.getElementById('cfg_flow_po_worker_delay_max');
    if (poWorkerDelayMax) poWorkerDelayMax.value = config.flowkit_worker_delay_max !== undefined ? config.flowkit_worker_delay_max : '20.0';

    const videoGenMode = document.getElementById('cfg_video_gen_mode');
    if (videoGenMode) {
      videoGenMode.value = config.video_gen_mode || 'selenium';
      videoGenMode.dispatchEvent(new Event('change'));
    }

    currentVideoPromptRound = 1;
    renderVideoGenTabs();
    renderVideoActiveRoundsDropdown();
    renderVideoPromptsForRound(1);
    
    // Apply last saved preset values to ensure all dropdowns and inputs are fully synced
    applyFlowVideoPreset(lastPresetName);
    applyFlowPoPreset(lastPoPresetName);
  } catch (e) {
        writeConsoleLine(`Failed to load video prompts: ${e.message}`, 'error', 'videoConsole');
  }
}

let flowKitPollingInterval = null;
let currentFlowTier = null;

function updateFlowVideoModelDropdowns(tier) {
  const modelDd = document.getElementById('cfg_flow_video_model');
  const poModelDd = document.getElementById('cfg_flow_po_video_model');
  
  if (modelDd) {
    const prevVal = modelDd.value || modelDd.dataset.pendingValue || '';
    modelDd.innerHTML = '';
    const optDefault = document.createElement('option');
    optDefault.value = '';
    optDefault.textContent = 'Default (Auto-resolve by Aspect Ratio)';
    modelDd.appendChild(optDefault);
    
    if (tier === 'PAYGATE_TIER_ONE') {
      const options = [
        { value: 'veo_3_1_i2v_s_fast_ultra', text: 'veo_3_1_i2v_s_fast_ultra (Ultra Fast 30s)' },
        { value: 'fast', text: 'veo3 (Quality / Fast)' },
        { value: 'omni_flash', text: 'omni_flash (Omni Flash)' },
        { value: 'lite', text: 'lite (Lite)' },
        { value: 'lite_low_priority', text: 'lite_low_priority (Lite Low Priority)' },
        { value: 'veo_3_1_r2v_fast', text: 'veo_3_1_r2v_fast (Reference Frame)' }
      ];
      options.forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.text;
        modelDd.appendChild(opt);
      });
    } else {
      const options = [
        { value: 'lite', text: 'veo_3_1_i2v_lite (Lite - มาตรฐาน)' },
        { value: 'veo_3_1_i2v_s_fast_ultra', text: 'veo_3_1_i2v_s_fast_ultra (Ultra Fast 30s)' },
        { value: 'omni_flash', text: 'omni_flash (Omni Flash)' },
        { value: 'lite_low_priority', text: 'lite_low_priority (Lite Low Priority)' },
        { value: 'veo_3_1_r2v_fast_landscape_ultra_relaxed', text: 'veo_3_1_r2v_fast_landscape_ultra_relaxed (Reference Frame Relaxed)' }
      ];
      options.forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.text;
        modelDd.appendChild(opt);
      });
    }
    if (prevVal && [...modelDd.options].some(o => o.value === prevVal)) {
      modelDd.value = prevVal;
      delete modelDd.dataset.pendingValue;
    }
  }
  
  if (poModelDd) {
    const prevVal = poModelDd.value || poModelDd.dataset.pendingValue || '';
    poModelDd.innerHTML = '';
    const optDefault = document.createElement('option');
    optDefault.value = '';
    optDefault.textContent = 'Default (Auto-resolve by Aspect Ratio)';
    poModelDd.appendChild(optDefault);
    
    if (tier === 'PAYGATE_TIER_ONE') {
      const options = [
        { value: 'veo_3_1_t2v_s_fast', text: 'veo_3_1_t2v_s_fast (Veo Fast / Quality)' },
        { value: 'abra_t2v_10s', text: 'abra_t2v_10s (Omni Flash 10s)' },
        { value: 'veo_3_1_t2v_lite', text: 'veo_3_1_t2v_lite (Lite)' },
        { value: 'veo_3_1_t2v_lite_low_priority', text: 'veo_3_1_t2v_lite_low_priority (Lite Low Priority)' }
      ];
      options.forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.text;
        poModelDd.appendChild(opt);
      });
    } else {
      const options = [
        { value: 'veo_3_1_t2v_lite_low_priority', text: 'veo_3_1_t2v_lite_low_priority (Lite Low Priority - แนะนำ)' },
        { value: 'abra_t2v_10s', text: 'abra_t2v_10s (Omni Flash 10s)' },
        { value: 'veo_3_1_t2v_lite', text: 'veo_3_1_t2v_lite (Lite)' }
      ];
      options.forEach(o => {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.text;
        poModelDd.appendChild(opt);
      });
    }
    if (prevVal && [...poModelDd.options].some(o => o.value === prevVal)) {
      poModelDd.value = prevVal;
      delete poModelDd.dataset.pendingValue;
    }
  }
}

function startFlowKitPolling() {
  if (flowKitPollingInterval) return;
  
  const updateStatus = async () => {
    try {
      const res = await jsonFetch('/api/flow/status');
      const badge = document.getElementById('flow_kit_status_badge');
      const hdrBadge = document.getElementById('fk_header_status');
      const poHdrBadge = document.getElementById('fk_po_header_status');
      
      const setConnected = (el) => {
        if (!el) return;
        el.textContent = 'Connected';
        el.style.background = 'rgba(16, 185, 129, 0.15)';
        el.style.borderColor = 'rgba(16, 185, 129, 0.25)';
        el.style.color = '#10b981';
      };
      
      const setDisconnected = (el) => {
        if (!el) return;
        el.textContent = 'Disconnected';
        el.style.background = 'rgba(245, 101, 101, 0.15)';
        el.style.borderColor = 'rgba(245, 101, 101, 0.25)';
        el.style.color = '#f56565';
      };
      
      if (res && res.connected) {
        setConnected(badge);
        setConnected(hdrBadge);
        setConnected(poHdrBadge);
        
        // Fetch current tier if connected
        try {
          const tierRes = await jsonFetch('/api/batch-uploader/flow-tier');
          if (tierRes && tierRes.tier) {
            const tierName = tierRes.tier === 'PAYGATE_TIER_ONE' ? 'Tier One (Premium)' : 'Tier Two (Free/Labs)';
            const tierColor = tierRes.tier === 'PAYGATE_TIER_ONE' ? '#10b981' : '#38bdf8';
            
            const tb1 = document.getElementById('fk_header_tier');
            const tb2 = document.getElementById('fk_po_header_tier');
            if (tb1) {
              tb1.textContent = tierName;
              tb1.style.color = tierColor;
            }
            if (tb2) {
              tb2.textContent = tierName;
              tb2.style.color = tierColor;
            }
            
            if (currentFlowTier !== tierRes.tier) {
              currentFlowTier = tierRes.tier;
              updateFlowVideoModelDropdowns(currentFlowTier);
            }
          }
        } catch (tierErr) {
          console.warn('Failed to fetch flow tier:', tierErr);
        }
      } else {
        setDisconnected(badge);
        setDisconnected(hdrBadge);
        setDisconnected(poHdrBadge);
        
        const tb1 = document.getElementById('fk_header_tier');
        const tb2 = document.getElementById('fk_po_header_tier');
        if (tb1) {
          tb1.textContent = 'Offline';
          tb1.style.color = 'rgba(255,255,255,0.4)';
        }
        if (tb2) {
          tb2.textContent = 'Offline';
          tb2.style.color = 'rgba(255,255,255,0.4)';
        }
      }
    } catch (err) {
      console.error('Failed to poll Flow Kit status:', err);
    }
  };
  
  updateStatus();
  flowKitPollingInterval = setInterval(updateStatus, 5000);
}

function stopFlowKitPolling() {
  if (flowKitPollingInterval) {
    clearInterval(flowKitPollingInterval);
    flowKitPollingInterval = null;
  }
}

// Add event listener for cfg_video_gen_mode change
document.getElementById('cfg_video_gen_mode')?.addEventListener('change', (e) => {
  const mode = e.target.value;
  const seleniumSection = document.getElementById('selenium_mode_section');
  const flowKitSection = document.getElementById('flow_kit_mode_section');
  const flowKitPromptOnlySection = document.getElementById('flow_kit_prompt_only_section');
  const flowKitDownloaderSection = document.getElementById('flow_kit_downloader_section');
  const scannedPairsSection = document.getElementById('scannedPairsSection');
  if (scannedPairsSection) scannedPairsSection.style.display = 'none';

  if (mode === 'flow_kit') {
    if (seleniumSection) seleniumSection.style.display = 'none';
    if (flowKitSection) flowKitSection.style.display = 'block';
    if (flowKitPromptOnlySection) flowKitPromptOnlySection.style.display = 'none';
    if (flowKitDownloaderSection) flowKitDownloaderSection.style.display = 'block';
    startFlowKitPolling();
    loadFlowKitProjects();
    calculateFlowKitPaths();
  } else if (mode === 'flow_kit_prompt_only') {
    if (seleniumSection) seleniumSection.style.display = 'none';
    if (flowKitSection) flowKitSection.style.display = 'none';
    if (flowKitPromptOnlySection) flowKitPromptOnlySection.style.display = 'block';
    if (flowKitDownloaderSection) flowKitDownloaderSection.style.display = 'block';
    startFlowKitPolling();
    loadFlowKitProjects();
  } else {
    if (seleniumSection) seleniumSection.style.display = 'block';
    if (flowKitSection) flowKitSection.style.display = 'none';
    if (flowKitPromptOnlySection) flowKitPromptOnlySection.style.display = 'none';
    if (flowKitDownloaderSection) flowKitDownloaderSection.style.display = 'none';
    stopFlowKitPolling();
  }
  saveVideoPrompts(true);
});

function renderVideoPromptsForRound(roundNum) {
  const container = document.getElementById('videoPromptList');
  if (!container) return;
  container.innerHTML = '';

  const prompts = videoPromptsByRound[roundNum] || [];
  const statuses = videoStatusesByRound[roundNum] || [];

  if (prompts.length === 0) {
    prompts.push('');
    videoPromptsByRound[roundNum] = prompts;
  }

  prompts.forEach((p, idx) => {
    const status = statuses[idx] || 'Idle';
    let statusClass = 'idle';
    if (status.toLowerCase().includes('failed') || status.toLowerCase().includes('error')) statusClass = 'error';
    if (status.toLowerCase().includes('success') || status.toLowerCase().includes('done')) statusClass = 'success';
    if (status.toLowerCase().includes('generating') || status.toLowerCase().includes('running')) statusClass = 'running';

    const row = document.createElement('div');
    row.className = 'prompt-row';
    row.style = 'display: flex; gap: 10px; align-items: flex-start; margin-bottom: 8px; width: 100%;';
    row.innerHTML = `
      <div style="padding: 10px; font-weight: bold; font-size: 0.85rem; color: #8da6ff; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; min-width: 30px; text-align: center; height: 38px; box-sizing: border-box; display: flex; align-items: center; justify-content: center;">
        ${idx + 1}
      </div>
      <textarea class="video-prompt-input" placeholder="วาง Animation Prompt ตรงนี้..." style="flex: 1; padding: 10px 12px; font-size: 0.9rem; border-radius: 10px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.08); color: #fff; min-height: 160px; resize: vertical; margin-bottom: 0;">${p}</textarea>
      <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
        <span class="status-badge ${statusClass}" style="padding: 6px 12px; font-size: 0.78rem; font-weight: bold; border-radius: 8px; min-width: 90px; text-align: center;">${status}</span>
        <div style="display: flex; gap: 6px;">
          <button class="retry-video-prompt-btn" data-idx="${idx}" style="padding: 6px 12px; font-size: 0.78rem; border-radius: 8px; background: rgba(72, 187, 120, 0.08); border-color: rgba(72, 187, 120, 0.15); color: #48bb78; margin: 0; height: auto;">Retry</button>
          <button class="secondary delete-video-prompt-btn" data-idx="${idx}" style="padding: 6px 12px; font-size: 0.78rem; border-radius: 8px; background: rgba(245, 101, 101, 0.08); border-color: rgba(245, 101, 101, 0.15); color: #f56565; margin: 0; height: auto;">Delete</button>
        </div>
      </div>
    `;
    
    const ta = row.querySelector('.video-prompt-input');
    ta.addEventListener('input', (e) => {
      videoPromptsByRound[roundNum][idx] = e.target.value;
    });

    const retryBtn = row.querySelector('.retry-video-prompt-btn');
    retryBtn.addEventListener('click', async () => {
      retryBtn.disabled = true;
      const origText = retryBtn.textContent;
      retryBtn.textContent = 'Retrying...';
      try {
        await videoRetryClick(roundNum);
      } finally {
        retryBtn.disabled = false;
        retryBtn.textContent = origText;
      }
    });

    const delBtn = row.querySelector('.delete-video-prompt-btn');
    delBtn.addEventListener('click', () => {
      videoPromptsByRound[roundNum].splice(idx, 1);
      videoStatusesByRound[roundNum].splice(idx, 1);
      renderVideoPromptsForRound(roundNum);
    });

    container.appendChild(row);
  });

  updateVideoPromptsBadge();
}

async function videoRetryClick(roundNum) {
  writeConsoleLine(`[Round ${roundNum}] กำลังเริ่มกระบวนการกดปุ่มลองอีกครั้ง (Retry)...`, 'info', 'videoConsole');
  try {
    const res = await jsonFetch('/api/step/video-retry', {
      method: 'POST',
      body: JSON.stringify({
        round_idx: roundNum
      })
    });
    if (res && res.ok) {
      writeConsoleLine(`[Round ${roundNum}] คลิกปุ่มลองอีกครั้งสำเร็จ!`, 'success', 'videoConsole');
      showToast(`คลิกปุ่มลองอีกครั้งของรอบที่ ${roundNum} สำเร็จ`, 'success');
    } else {
      writeConsoleLine(`[Round ${roundNum}] การกดปุ่มลองอีกครั้งล้มเหลว: ${res ? res.detail : 'ไม่ทราบสาเหตุ'}`, 'error', 'videoConsole');
      showToast(`กด Retry ล้มเหลว: ${res ? res.detail : 'ไม่ทราบสาเหตุ'}`, 'error');
    }
  } catch (err) {
    writeConsoleLine(`[Round ${roundNum}] เกิดข้อผิดพลาดขณะส่งคำสั่ง Retry: ${err.message}`, 'error', 'videoConsole');
    showToast(`เกิดข้อผิดพลาด: ${err.message}`, 'error');
  }
}

function updateVideoPromptsBadge() {
  const container = document.getElementById('videoPromptList');
  if (!container) return;
  const inputs = Array.from(container.querySelectorAll('.video-prompt-input')).map(x => x.value.trim()).filter(Boolean);
  const badge = document.getElementById('videoPromptsCountBadge');
  if (badge) {
    badge.textContent = `${inputs.length} Prompts`;
  }
}

async function saveVideoPrompts(silent = false) {
  const isSilent = silent === true;
  commitCurrentVideoRoundFromDOM();
  const msg = document.getElementById('videoPromptMsg');
  if (!isSilent && msg) {
    msg.classList.remove('error');
    msg.textContent = 'Saving...';
  }
  try {
    const currentConfig = await jsonFetch('/api/config');
    const payload = { 
      ...currentConfig, 
      auto_retry_mode: !!document.getElementById('cfg_auto_retry_mode')?.checked,
      google_flow_email: document.getElementById('cfg_google_flow_email')?.value.trim() || 'dogdadcatmom@gmail.com',
      google_flow_project_name: document.getElementById('cfg_google_flow_project_name')?.value.trim() || '7-1',
      video_wait_seconds: document.getElementById('cfg_video_wait_seconds')?.value.trim() || '10-30',
      video_input_selector: document.getElementById('cfg_video_input_selector')?.value.trim() || '',
      video_settings_selector: document.getElementById('cfg_video_settings_selector')?.value.trim() || '',
      video_submit_selector: document.getElementById('cfg_video_submit_selector')?.value.trim() || '',
      video_gen_mode: document.getElementById('cfg_video_gen_mode')?.value || 'selenium',
      flowkit_worker_delay_min: parseFloat(document.getElementById('cfg_flow_po_worker_delay_min')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_min')?.value) || 10.0,
      flowkit_worker_delay_max: parseFloat(document.getElementById('cfg_flow_po_worker_delay_max')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_max')?.value) || 20.0,
    };
    
    for (const k in payload) {
      if (k === 'video_prompts' || k.startsWith('video_prompts_') || 
          k === 'video_prompt_statuses' || k.startsWith('video_prompt_statuses_') || 
          k.startsWith('video_round_active_')) {
        delete payload[k];
      }
    }

    let activeState = {};
    try {
      const saved = localStorage.getItem('videoGenActiveRoundsState');
      if (saved) activeState = JSON.parse(saved);
    } catch (e) {}

    for (let r = 1; r <= getVideoGenMaxRound(); r++) {
      const p_key = r === 1 ? 'video_prompts' : `video_prompts_${r}`;
      const s_key = r === 1 ? 'video_prompt_statuses' : `video_prompt_statuses_${r}`;
      payload[p_key] = videoPromptsByRound[r] || [];
      payload[s_key] = videoStatusesByRound[r] || [];
      payload[`video_round_active_${r}`] = activeState[r] !== false;
    }
    
    await jsonFetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!isSilent && msg) {
      msg.textContent = 'Saved successfully';
      setTimeout(() => { msg.textContent = ''; }, 2000);
    }
  } catch (e) {
    if (msg) {
      msg.textContent = `Error: ${e.message}`;
      msg.classList.add('error');
    }
  }
}

function commitCurrentVideoRoundFromDOM() {
  const container = document.getElementById('videoPromptList');
  if (!container) return;
  const inputs = Array.from(container.querySelectorAll('.video-prompt-input'));
  videoPromptsByRound[currentVideoPromptRound] = inputs.map(x => x.value);
}

function videoPromptRowTemplate(val, status = 'Idle') {
  const row = document.createElement('div');
  row.className = 'prompt-row';
  row.style = 'display: flex; gap: 10px; align-items: flex-start; margin-bottom: 8px; width: 100%;';
  
  const roundNum = currentVideoPromptRound;
  if (!videoPromptsByRound[roundNum]) {
    videoPromptsByRound[roundNum] = [];
  }
  const idx = videoPromptsByRound[roundNum].length;
  videoPromptsByRound[roundNum].push(val);
  if (!videoStatusesByRound[roundNum]) {
    videoStatusesByRound[roundNum] = [];
  }
  videoStatusesByRound[roundNum].push(status);

  let statusClass = 'idle';
  if (status.toLowerCase().includes('failed') || status.toLowerCase().includes('error')) statusClass = 'error';
  if (status.toLowerCase().includes('success') || status.toLowerCase().includes('done')) statusClass = 'success';
  if (status.toLowerCase().includes('generating') || status.toLowerCase().includes('running')) statusClass = 'running';

  row.innerHTML = `
    <div style="padding: 10px; font-weight: bold; font-size: 0.85rem; color: #8da6ff; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; min-width: 30px; text-align: center; height: 38px; box-sizing: border-box; display: flex; align-items: center; justify-content: center;">
      ${idx + 1}
    </div>
    <textarea class="video-prompt-input" placeholder="วาง Animation Prompt ตรงนี้..." style="flex: 1; padding: 10px 12px; font-size: 0.9rem; border-radius: 10px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.08); color: #fff; min-height: 160px; resize: vertical; margin-bottom: 0;">${val}</textarea>
    <div style="display: flex; flex-direction: column; gap: 8px; align-items: flex-end;">
      <span class="status-badge ${statusClass}" style="padding: 6px 12px; font-size: 0.78rem; font-weight: bold; border-radius: 8px; min-width: 90px; text-align: center;">${status}</span>
      <button class="secondary delete-video-prompt-btn" data-idx="${idx}" style="padding: 6px 12px; font-size: 0.78rem; border-radius: 8px; background: rgba(245, 101, 101, 0.08); border-color: rgba(245, 101, 101, 0.15); color: #f56565; margin: 0; height: auto;">Delete</button>
    </div>
  `;

  const ta = row.querySelector('.video-prompt-input');
  ta.addEventListener('input', (e) => {
    videoPromptsByRound[roundNum][idx] = e.target.value;
  });

  const delBtn = row.querySelector('.delete-video-prompt-btn');
  delBtn.addEventListener('click', () => {
    videoPromptsByRound[roundNum].splice(idx, 1);
    videoStatusesByRound[roundNum].splice(idx, 1);
    renderVideoPromptsForRound(roundNum);
  });

  return row;
}

function runVideoCooldown(roundNum, seconds) {
  return new Promise((resolve) => {
    stopVideoCooldown();
    let timeLeft = seconds;
    const tracker = document.getElementById('videoCooldownTracker');
    const rSpan = document.getElementById('videoCooldownRound');
    const tSpan = document.getElementById('videoCooldownTime');

    if (tracker) tracker.style.display = 'block';
    if (rSpan) rSpan.textContent = roundNum;
    if (tSpan) tSpan.textContent = `${timeLeft} วินาที`;

    videoCooldownInterval = setInterval(async () => {
      timeLeft--;
      if (tSpan) tSpan.textContent = `${timeLeft} วินาที`;

      // Scan for retry buttons of failed rounds every 5 seconds during cooldown
      const isAutoRetry = !!document.getElementById('cfg_auto_retry_mode')?.checked;
      if (isAutoRetry && timeLeft > 0 && (timeLeft % 5 === 0) && !isScanningRetry) {
        isScanningRetry = true;
        try {
          const res = await jsonFetch('/api/step/video-retry-scan', {
            method: 'POST',
            body: JSON.stringify({ max_round_idx: roundNum })
          });
          if (res && res.clicked_rounds && res.clicked_rounds.length > 0) {
            writeConsoleLine(`[Cooldown Scan] คลิกปุ่มลองอีกครั้งของรอบ: ${res.clicked_rounds.join(', ')}`, 'success', 'videoConsole');
            res.clicked_rounds.forEach(r => {
              if (videoStatusesByRound[r]) {
                videoStatusesByRound[r] = videoStatusesByRound[r].map(s => {
                  if (s === 'Failed' || s === 'Idle') return 'Retried / Cooldown';
                  return s;
                });
                if (r === currentVideoPromptRound) {
                  renderVideoPromptsForRound(r);
                }
              }
            });
            await saveVideoPrompts(true);
          }
        } catch (err) {
          console.warn('Retry scan failed:', err);
        } finally {
          isScanningRetry = false;
        }
      }

      if (timeLeft <= 0 || shouldStopVideoGeneration) {
        stopVideoCooldown();
        resolve();
      }
    }, 1000);
  });
}

function stopVideoCooldown() {
  if (videoCooldownInterval) {
    clearInterval(videoCooldownInterval);
    videoCooldownInterval = null;
  }
  const tracker = document.getElementById('videoCooldownTracker');
  if (tracker) tracker.style.display = 'none';
}

function initVideoGenListeners() {
  document.querySelectorAll('.video-prompt-tab-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      if (e.target.tagName === 'INPUT') return;

      commitCurrentVideoRoundFromDOM();
      
      document.querySelectorAll('.video-prompt-tab-btn').forEach(b => {
        b.classList.remove('active');
        b.style.background = 'transparent';
        b.style.color = 'rgba(255,255,255,0.6)';
        b.style.border = '1px solid rgba(255,255,255,0.1)';
        b.style.fontWeight = 'normal';
      });

      btn.classList.add('active');
      btn.style.background = 'rgba(255,255,255,0.05)';
      btn.style.color = '#fff';
      btn.style.border = '1px solid rgba(255,255,255,0.15)';
      btn.style.fontWeight = 'bold';

      const roundNum = parseInt(btn.dataset.round, 10);
      currentVideoPromptRound = roundNum;
      
      renderVideoPromptsForRound(roundNum);
    });
  });

  const addVideoRoundBtn = document.getElementById('addVideoRoundBtn');
  if (addVideoRoundBtn) {
    addVideoRoundBtn.addEventListener('click', () => {
      const nextRound = getVideoGenMaxRound() + 1;
      initVideoGenRound(nextRound);
      renderVideoGenTabs();
      renderVideoActiveRoundsDropdown();
      const newTab = document.querySelector(`.video-prompt-tab-btn[data-round="${nextRound}"]`);
      if (newTab) newTab.click();
      saveVideoPrompts(true);
    });
  }



  const resetAllVideoRoundsBtn = document.getElementById('resetAllVideoRoundsBtn');
  const resetAllVideoRoundsBtn2 = document.getElementById('resetAllVideoRoundsBtn2');
  
  const handleVideoResetAll = async () => {
    if (!confirm('ยืนยันลบ Round วิดีโอทั้งหมดและรีเซ็ตค่า?')) return;
    videoPromptsByRound = { 1: [] };
    videoStatusesByRound = { 1: [] };
    currentVideoPromptRound = 1;
    localStorage.removeItem('videoGenActiveRoundsState');
    renderVideoGenTabs();
    renderVideoActiveRoundsDropdown();
    renderVideoPromptsForRound(1);
    await saveVideoPrompts(true);
    showToast('รีเซ็ตทุก Round ของวิดีโอสำเร็จ', 'success');
  };

  if (resetAllVideoRoundsBtn) {
    resetAllVideoRoundsBtn.addEventListener('click', handleVideoResetAll);
  }
  if (resetAllVideoRoundsBtn2) {
    resetAllVideoRoundsBtn2.addEventListener('click', handleVideoResetAll);
  }

  const videoActiveRoundsBtn = document.getElementById('videoActiveRoundsBtn');
  const videoActiveRoundsMenu = document.getElementById('videoActiveRoundsMenu');
  if (videoActiveRoundsBtn && videoActiveRoundsMenu) {
    videoActiveRoundsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      renderVideoActiveRoundsDropdown();
      videoActiveRoundsMenu.style.display = videoActiveRoundsMenu.style.display === 'none' ? 'block' : 'none';
    });
    document.addEventListener('click', (e) => {
      if (!videoActiveRoundsMenu.contains(e.target) && e.target !== videoActiveRoundsBtn) {
        videoActiveRoundsMenu.style.display = 'none';
      }
    });
    videoActiveRoundsMenu.addEventListener('click', (e) => e.stopPropagation());
  }

  const selectAllVideoRoundsBtn = document.getElementById('selectAllVideoRoundsBtn');
  const deselectAllVideoRoundsBtn = document.getElementById('deselectAllVideoRoundsBtn');
  
  if (selectAllVideoRoundsBtn) {
    selectAllVideoRoundsBtn.addEventListener('click', () => {
      let activeState = {};
      const maxRounds = getVideoGenMaxRound();
      for (let r = 1; r <= maxRounds; r++) activeState[r] = true;
      localStorage.setItem('videoGenActiveRoundsState', JSON.stringify(activeState));
      renderVideoActiveRoundsDropdown();
      renderVideoGenTabs();
      saveVideoPrompts(true);
    });
  }
  
  if (deselectAllVideoRoundsBtn) {
    deselectAllVideoRoundsBtn.addEventListener('click', () => {
      let activeState = {};
      const maxRounds = getVideoGenMaxRound();
      for (let r = 1; r <= maxRounds; r++) activeState[r] = false;
      localStorage.setItem('videoGenActiveRoundsState', JSON.stringify(activeState));
      renderVideoActiveRoundsDropdown();
      renderVideoGenTabs();
      saveVideoPrompts(true);
    });
  }

  const saveBtn = document.getElementById('saveVideoPromptsBtn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => saveVideoPrompts(false));
  }

  const addBtn = document.getElementById('addVideoPromptBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      commitCurrentVideoRoundFromDOM();
      if (!videoPromptsByRound[currentVideoPromptRound]) {
        videoPromptsByRound[currentVideoPromptRound] = [];
      }
      videoPromptsByRound[currentVideoPromptRound].push('');
      renderVideoPromptsForRound(currentVideoPromptRound);
    });
  }

  const delAllBtn = document.getElementById('deleteAllVideoPromptsBtn');
  if (delAllBtn) {
    delAllBtn.addEventListener('click', async () => {
      const proceed = confirm("คุณต้องการลบพรอพต์ทั้งหมดใน Round ปัจจุบันใช่หรือไม่?");
      if (!proceed) return;
      videoPromptsByRound[currentVideoPromptRound] = [];
      videoStatusesByRound[currentVideoPromptRound] = [];
      renderVideoPromptsForRound(currentVideoPromptRound);
      await saveVideoPrompts(true);
    });
  }

  // Duplicate resetAllVideoRoundsBtn listener removed

  const clearConsoleBtn = document.getElementById('clearVideoConsoleBtn');
  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      const consoleBox = document.getElementById('videoConsole');
      if (consoleBox) {
        consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
      }
    });
  }

  const browseVideoLakornPathBtn = document.getElementById('browseVideoLakornPathBtn');
  const cfgVideoLakornPathInput = document.getElementById('cfg_video_lakorn_path');

  if (cfgVideoLakornPathInput) {
    cfgVideoLakornPathInput.addEventListener('input', (e) => {
      // Auto-save on input removed. Scoped to presets only.
    });
  }

  if (browseVideoLakornPathBtn && cfgVideoLakornPathInput) {
    browseVideoLakornPathBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          cfgVideoLakornPathInput.value = res.path;
          cfgVideoLakornPathInput.dispatchEvent(new Event('input'));
        }
      } catch (e) {
        showToast(`Failed to browse directory: ${e.message}`, 'error');
      }
    });
  }

  const videoLakornTonInput = document.getElementById('cfg_video_lakorn_ton');
  const videoLakornEpInput = document.getElementById('cfg_video_lakorn_ep');
  if (videoLakornTonInput) {
    videoLakornTonInput.addEventListener('input', (e) => {
      let val = e.target.value;
      val = val.replace(/[^a-zA-Z0-9\s._-]/g, '');
      e.target.value = val;
      // Auto-save on input removed. Scoped to presets only.
    });
  }

  if (videoLakornEpInput) {
    videoLakornEpInput.addEventListener('input', (e) => {
      let val = e.target.value;
      val = val.replace(/[^a-zA-Z0-9\s._-]/g, '');
      e.target.value = val;
      // Auto-save on input removed. Scoped to presets only.
    });
  }

  const btnImportVideoLakornAuto = document.getElementById('btnImportVideoLakornAuto');
  if (btnImportVideoLakornAuto) {
    btnImportVideoLakornAuto.addEventListener('click', async () => {
      const path = cfgVideoLakornPathInput?.value.trim();
      const tonVal = videoLakornTonInput?.value.trim();
      const epVal = videoLakornEpInput?.value.trim();
      if (!path) {
        showToast('กรุณาระบุ ละคร Path (Video)', 'error');
        if (cfgVideoLakornPathInput) cfgVideoLakornPathInput.focus();
        return;
      }
      if (!tonVal) {
        showToast('กรุณาระบุตอนของละครก่อน (เช่น 1)', 'error');
        if (videoLakornTonInput) videoLakornTonInput.focus();
        return;
      }
      if (!epVal) {
        showToast('กรุณาระบุ EP ของละครก่อน (เช่น 2)', 'error');
        if (videoLakornEpInput) videoLakornEpInput.focus();
        return;
      }

      btnImportVideoLakornAuto.disabled = true;
      const btnText = btnImportVideoLakornAuto.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'กำลังนำเข้า...';
      else btnImportVideoLakornAuto.textContent = 'กำลังนำเข้า...';

      try {
        const res = await jsonFetch('/api/utils/import-lakorn-video-auto', {
          method: 'POST',
          body: JSON.stringify({ lakorn_path: path, ton_num: tonVal, ep_num: epVal })
        });
        if (res.ok && res.prompts_by_round) {
          videoPromptsByRound = res.prompts_by_round;
          videoStatusesByRound = {};
          
          const maxRounds = getVideoGenMaxRound();
          const videoActiveState = {};
          for (let r = 1; r <= maxRounds; r++) {
            initVideoGenRound(r);
            videoActiveState[r] = true;
          }
          localStorage.setItem('videoGenActiveRoundsState', JSON.stringify(videoActiveState));
          
          renderVideoGenTabs();
          renderVideoActiveRoundsDropdown();
          renderVideoPromptsForRound(currentVideoPromptRound);
          await saveVideoPrompts(true);
          showToast(res.message || 'นำเข้าพรอพต์วิดีโอสำเร็จ', 'success');
        }
      } catch (e) {
        showToast(`นำเข้าพรอพต์วิดีโอไม่สำเร็จ: ${e.message}`, 'error');
      } finally {
        btnImportVideoLakornAuto.disabled = false;
        const btnText = btnImportVideoLakornAuto.querySelector('.btn-text');
        if (btnText) btnText.textContent = '📥 เพิ่มข้อมูลละคร Auto';
        else btnImportVideoLakornAuto.textContent = '📥 เพิ่มข้อมูลละคร Auto';
      }
    });
  }

  const setupSetDefaultBtn = (btnId, inputId, configKey, successMsg) => {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (btn && input) {
      btn.addEventListener('click', async () => {
        const val = input.value.trim();
        try {
          const res = await jsonFetch('/api/config/set-default', {
            method: 'POST',
            body: JSON.stringify({ key: configKey, value: val })
          });
          if (res.ok) {
            showToast(successMsg, 'success');
          }
        } catch (e) {
          showToast(`Failed to set default: ${e.message}`, 'error');
        }
      });
    }
  };


  setupSetDefaultBtn('setGoogleFlowEmailDefaultBtn', 'cfg_google_flow_email', 'google_flow_email', 'ตั้งค่าอีเมลล็อกอิน Google Flow เรียบร้อยแล้ว');
  setupSetDefaultBtn('setGoogleFlowProjectNameDefaultBtn', 'cfg_google_flow_project_name', 'google_flow_project_name', 'ตั้งค่าชื่อโปรเจค Google Flow เรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoWaitSecondsDefaultBtn', 'cfg_video_wait_seconds', 'video_wait_seconds', 'ตั้งค่าเวลารอเป็นค่าเริ่มต้นเรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoInputSelectorDefaultBtn', 'cfg_video_input_selector', 'video_input_selector', 'ตั้งค่า CSS Selector ช่องป้อนพรอพต์เรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoSettingsSelectorDefaultBtn', 'cfg_video_settings_selector', 'video_settings_selector', 'ตั้งค่า CSS Selector ปุ่มตั้งค่าเรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoSubmitSelectorDefaultBtn', 'cfg_video_submit_selector', 'video_submit_selector', 'ตั้งค่า CSS Selector ปุ่มส่งพรอพต์เรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoLakornPathDefaultBtn', 'cfg_video_lakorn_path', 'video_lakorn_path', 'ตั้งค่า ละคร Path (Video) เป็นค่าเริ่มต้นเรียบร้อยแล้ว');
  setupSetDefaultBtn('setFlowLakornPathDefaultBtn', 'cfg_flow_lakorn_path', 'video_lakorn_path', 'ตั้งค่า ละคร Path เป็นค่าเริ่มต้นเรียบร้อยแล้ว');
  setupSetDefaultBtn('setVideoLakornEpDefaultBtn', 'cfg_video_lakorn_ep', 'video_lakorn_ep', 'ตั้งค่า ตอนละคร (Video) เป็นค่าเริ่มต้นเรียบร้อยแล้ว');

  const autoRetryCheckbox = document.getElementById('cfg_auto_retry_mode');
  if (autoRetryCheckbox) {
    autoRetryCheckbox.addEventListener('change', () => {
      saveVideoPrompts(true);
    });
  }

  const workerDelayMinInput = document.getElementById('cfg_flowkit_worker_delay_min');
  if (workerDelayMinInput) {
    workerDelayMinInput.addEventListener('change', () => {
      saveVideoPrompts(true);
    });
  }

  const workerDelayMaxInput = document.getElementById('cfg_flowkit_worker_delay_max');
  if (workerDelayMaxInput) {
    workerDelayMaxInput.addEventListener('change', () => {
      saveVideoPrompts(true);
    });
  }

  const poWorkerDelayMinInput = document.getElementById('cfg_flow_po_worker_delay_min');
  if (poWorkerDelayMinInput) {
    poWorkerDelayMinInput.addEventListener('change', () => {
      const standardInput = document.getElementById('cfg_flowkit_worker_delay_min');
      if (standardInput) standardInput.value = poWorkerDelayMinInput.value;
      saveVideoPrompts(true);
    });
  }

  const poWorkerDelayMaxInput = document.getElementById('cfg_flow_po_worker_delay_max');
  if (poWorkerDelayMaxInput) {
    poWorkerDelayMaxInput.addEventListener('change', () => {
      const standardInput = document.getElementById('cfg_flowkit_worker_delay_max');
      if (standardInput) standardInput.value = poWorkerDelayMaxInput.value;
      saveVideoPrompts(true);
    });
  }

  const btnRunGoogleFlow = document.getElementById('btnRunGoogleFlow');
  const btnStopVideoGeneration = document.getElementById('btnStopVideoGeneration');

  if (btnRunGoogleFlow) {
    btnRunGoogleFlow.addEventListener('click', async () => {
      commitCurrentVideoRoundFromDOM();
      const googleFlowPathVal = '';
      const googleFlowEmailVal = document.getElementById('cfg_google_flow_email')?.value.trim() || 'dogdadcatmom@gmail.com';
      const googleFlowProjectNameVal = document.getElementById('cfg_google_flow_project_name')?.value.trim() || '7-1';
      const inputSelectorVal = document.getElementById('cfg_video_input_selector')?.value.trim() || '';
      const settingsSelectorVal = document.getElementById('cfg_video_settings_selector')?.value.trim() || '';
      const submitSelectorVal = document.getElementById('cfg_video_submit_selector')?.value.trim() || '';
      const waitSecondsVal = document.getElementById('cfg_video_wait_seconds')?.value.trim() || '10-30';

      let activeRounds = [];
      for (let r = 1; r <= getVideoGenMaxRound(); r++) {
        const checkbox = document.querySelector(`.video-dropdown-round-cb[data-round="${r}"]`);
        if (checkbox && checkbox.checked) {
          activeRounds.push(r);
        }
      }

      if (activeRounds.length === 0) {
        showToast('ไม่มี Round ไหนเปิดทำงานอยู่เลย กรุณาเลือกอย่างน้อย 1 Round', 'error');
        return;
      }

      btnRunGoogleFlow.disabled = true;
      const btnText = btnRunGoogleFlow.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'กำลังทำงาน...';
      else btnRunGoogleFlow.textContent = 'กำลังทำงาน...';

      if (btnStopVideoGeneration) {
        btnStopVideoGeneration.style.display = 'block';
        btnStopVideoGeneration.disabled = false;
        const stopBtnText = btnStopVideoGeneration.querySelector('.btn-text');
        if (stopBtnText) stopBtnText.textContent = 'Force Stop Generation';
        else btnStopVideoGeneration.textContent = 'Force Stop Generation';
      }
      shouldStopVideoGeneration = false;

      writeConsoleLine('=== เริ่มต้นการทำงาน Google Flow Automation ===', 'system', 'videoConsole');

      const cooldownTracker = document.getElementById('videoCooldownTracker');
      if (cooldownTracker) cooldownTracker.style.display = 'none';

      let isFirstPrompt = true;
      try {
        for (let idx = 0; idx < activeRounds.length; idx++) {
          const r = activeRounds[idx];
          if (shouldStopVideoGeneration) {
            writeConsoleLine('การทำงานถูกบังคับให้หยุด (Force Stopped)', 'warning', 'videoConsole');
            break;
          }

          const prompts = videoPromptsByRound[r] || [];
          const activePrompts = prompts.map(x => x.trim()).filter(Boolean);

          if (activePrompts.length === 0) {
            writeConsoleLine(`[Round ${r}] ไม่มีพรอพต์ทำงาน ข้าม...`, 'warning', 'videoConsole');
            continue;
          }

          writeConsoleLine(`[Round ${r}] เริ่มส่งพรอพต์จำนวน ${activePrompts.length} ข้อความ...`, 'info', 'videoConsole');
          
          videoStatusesByRound[r] = activePrompts.map(() => 'Idle');
          renderVideoPromptsForRound(r);

          for (let pIdx = 0; pIdx < activePrompts.length; pIdx++) {
            if (shouldStopVideoGeneration) break;

            const p = activePrompts[pIdx];

            const isAutoRetry = !!document.getElementById('cfg_auto_retry_mode')?.checked;
            let success = false;

            const videoGenModeVal = document.getElementById('cfg_video_gen_mode')?.value || 'selenium';
            let videoModelVal = 'veo_3_1_i2v_lite_low_priority';
            let outputCountVal = 1;
            let upscaleResolutionVal = 'NONE';
            
            if (videoGenModeVal === 'flow_kit_prompt_only') {
              videoModelVal = document.getElementById('cfg_flow_po_video_model')?.value || 'veo_3_1_t2v_lite_low_priority';
              outputCountVal = parseInt(document.getElementById('cfg_flow_po_output_count')?.value, 10) || 1;
              upscaleResolutionVal = document.getElementById('cfg_flow_po_upscale_auto')?.value || 'NONE';
            } else if (videoGenModeVal === 'flow_kit') {
              videoModelVal = document.getElementById('cfg_flow_video_model')?.value || 'veo_3_1_i2v_lite_low_priority';
              outputCountVal = parseInt(document.getElementById('cfg_flow_output_count')?.value, 10) || 1;
              upscaleResolutionVal = document.getElementById('cfg_flow_upscale_auto')?.value || 'NONE';
            }

            const countToGen = (videoGenModeVal === 'flow_kit' || videoGenModeVal === 'flow_kit_prompt_only') ? outputCountVal : 1;

            for (let outIdx = 0; outIdx < countToGen; outIdx++) {
              if (shouldStopVideoGeneration) break;

              const outLabel = countToGen > 1 ? ` (อันที่ ${outIdx + 1}/${countToGen})` : '';
              writeConsoleLine(`[Round ${r} - ${pIdx + 1}/${activePrompts.length}] กำลังส่งพรอพต์${outLabel}: "${p}"`, 'info', 'videoConsole');
              
              videoStatusesByRound[r][pIdx] = countToGen > 1 ? `Generating (${outIdx + 1}/${countToGen})...` : 'Generating...';
              renderVideoPromptsForRound(r);

              // Generate random cooldown based on user input (e.g. "10-30" or "60")
              let randomCooldown = 30;
              if (waitSecondsVal.includes('-')) {
                const parts = waitSecondsVal.split('-');
                const minW = parseInt(parts[0], 10) || 10;
                const maxW = parseInt(parts[1], 10) || 30;
                randomCooldown = Math.floor(Math.random() * (maxW - minW + 1)) + minW;
              } else {
                randomCooldown = parseInt(waitSecondsVal, 10) || 30;
              }

              let stepResponse = null;
              writeConsoleLine(`Executing action: /api/step/video-gen${outLabel}...`, 'system', 'videoConsole');
              try {
                stepResponse = await jsonFetch('/api/step/video-gen', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    prompt: p,
                    round_idx: r,
                    sub_idx: outIdx + 1,
                    total_outputs: countToGen,
                    google_flow_path: googleFlowPathVal,
                    google_flow_email: googleFlowEmailVal,
                    google_flow_project_name: googleFlowProjectNameVal,
                    video_input_selector: inputSelectorVal,
                    video_settings_selector: settingsSelectorVal,
                    video_submit_selector: submitSelectorVal,
                    video_wait_seconds: randomCooldown,
                    is_first_run: isFirstPrompt,
                    auto_retry_mode: isAutoRetry,
                    video_gen_mode: videoGenModeVal,
                    video_model: videoModelVal,
                    output_count: 1,
                    upscale_resolution: upscaleResolutionVal
                  })
                });
                writeConsoleLine(`Action completed: /api/step/video-gen${outLabel}`, 'success', 'videoConsole');
                success = true;
              } catch (e) {
                writeConsoleLine(`Action failed${outLabel}: ${e.message}`, 'error', 'videoConsole');
                success = false;
              }

              isFirstPrompt = false;

              if (!success) {
                videoStatusesByRound[r][pIdx] = 'Failed';
                renderVideoPromptsForRound(r);
                writeConsoleLine(`[Round ${r} - ${pIdx + 1}/${activePrompts.length}] ส่งไม่สำเร็จ บังคับหยุดการทำงาน`, 'error', 'videoConsole');
                shouldStopVideoGeneration = true;
                break;
              }

              videoStatusesByRound[r][pIdx] = isAutoRetry ? 'Retried / Cooldown' : 'Sent / Cooldown';
              renderVideoPromptsForRound(r);

              // Asynchronously track Flow Kit request completion in background
              if (stepResponse?.request_id && (videoGenModeVal === 'flow_kit' || videoGenModeVal === 'flow_kit_prompt_only')) {
                const reqId = stepResponse.request_id;
                const targetR = r;
                const targetIdx = pIdx;
                const checkBgStatus = async () => {
                  for (let poll = 0; poll < 120; poll++) {
                    await new Promise(res => setTimeout(res, 5000));
                    try {
                      const st = await jsonFetch(`/api/requests/${reqId}`);
                      if (!st) continue;
                      if (st.status === 'COMPLETED') {
                        videoStatusesByRound[targetR][targetIdx] = 'Completed';
                        renderVideoPromptsForRound(targetR);
                        writeConsoleLine(`[Round ${targetR} - ข้อความที่ ${targetIdx + 1}${outLabel}] ✅ ตรวจพบวิดีโอสร้างเสร็จเรียบร้อยแล้ว`, 'success', 'videoConsole');
                        break;
                      } else if (st.status === 'FAILED') {
                        videoStatusesByRound[targetR][targetIdx] = 'Failed';
                        renderVideoPromptsForRound(targetR);
                        writeConsoleLine(`[Round ${targetR} - ข้อความที่ ${targetIdx + 1}${outLabel}] ❌ วิดีโอล้มเหลว: ${st.error_message || 'ไม่ทราบสาเหตุ'}`, 'error', 'videoConsole');
                        break;
                      }
                    } catch (pollErr) {
                      // Ignore transient errors
                    }
                  }
                };
                checkBgStatus();
              }

              // Delay between multiple outputs for the SAME prompt
              if (outIdx < countToGen - 1) {
                writeConsoleLine(`[Round ${r} - ${pIdx + 1}/${activePrompts.length}] รอคอยระหว่างอันที่ ${outIdx + 1} กับ ${outIdx + 2}: ${randomCooldown} วินาที`, 'info', 'videoConsole');
                await runVideoCooldown(r, randomCooldown);
              }
            } // end for outIdx

            if (shouldStopVideoGeneration) break;

            // Delay before moving to the next prompt in sequence
            if (pIdx < activePrompts.length - 1) {
              let nextCooldown = 30;
              if (waitSecondsVal.includes('-')) {
                const parts = waitSecondsVal.split('-');
                const minW = parseInt(parts[0], 10) || 10;
                const maxW = parseInt(parts[1], 10) || 30;
                nextCooldown = Math.floor(Math.random() * (maxW - minW + 1)) + minW;
              } else {
                nextCooldown = parseInt(waitSecondsVal, 10) || 30;
              }
              writeConsoleLine(`[Round ${r} - ${pIdx + 1}/${activePrompts.length}] รอคอยก่อนไปลำดับถัดไป (${pIdx + 2}/${activePrompts.length}): ${nextCooldown} วินาที`, 'info', 'videoConsole');
              await runVideoCooldown(r, nextCooldown);
            }
          }

          if (shouldStopVideoGeneration) break;
        }

        writeConsoleLine('=== เสร็จสิ้นการทำงานทั้งหมด ===', 'success', 'videoConsole');
      } catch (e) {
        writeConsoleLine(`เกิดข้อผิดพลาดในการทำงาน: ${e.message}`, 'error', 'videoConsole');
      } finally {
        btnRunGoogleFlow.disabled = false;
        const btnText = btnRunGoogleFlow.querySelector('.btn-text');
        if (btnText) btnText.textContent = '▶️ RUN GOOGLE FLOW AUTOMATION';
        else btnRunGoogleFlow.textContent = '▶️ RUN GOOGLE FLOW AUTOMATION';
        if (btnStopVideoGeneration) btnStopVideoGeneration.style.display = 'none';
        
        // Restore currently viewed round prompts to DOM
        renderVideoPromptsForRound(currentVideoPromptRound);
        await saveVideoPrompts(true);
      }
    });
  }

  if (btnStopVideoGeneration) {
    btnStopVideoGeneration.addEventListener('click', async () => {
      shouldStopVideoGeneration = true;
      const btnText = btnStopVideoGeneration.querySelector('.btn-text');
      if (btnText) btnText.textContent = 'กำลังหยุดการทำงาน...';
      else btnStopVideoGeneration.textContent = 'กำลังหยุดการทำงาน...';
      btnStopVideoGeneration.disabled = true;
      stopVideoCooldown();

      writeConsoleLine('Force Stop: Requesting immediate cancellation...', 'warning', 'videoConsole');

      try {
        await jsonFetch('/api/requests/cancel-all', { method: 'POST' });
      } catch (_) {}

      const select = document.getElementById('profileSelect');
      const selected = (profileCache || []).find(x => x.name === select?.value);
      const port = selected ? Number(selected.debug_port || 9222) : 9222;

      try {
        writeConsoleLine(`Force Stop: Stopping active operations on port ${port}...`, 'warning', 'videoConsole');
        const res = await jsonFetch('/api/profiles/force-kill', {
          method: 'POST',
          body: JSON.stringify({ port: port })
        });
        if (res && res.ok) {
          writeConsoleLine(`Force Stop: Successfully stopped operations on port ${port}.`, 'success', 'videoConsole');
        } else {
          writeConsoleLine(`Force Stop: Operation stop status: ${res ? res.message : 'Unknown'}`, 'info', 'videoConsole');
        }
      } catch (err) {
        writeConsoleLine(`Force Stop: Error calling force-kill endpoint: ${err.message}`, 'error', 'videoConsole');
      }
    });
  }
  
  initFlowKitUploaderListeners();
}


// --- Meta Auto Post Logic ---
let metaPostQueue = [];

function loadMetaPresets(presets) {
  const select = document.getElementById('metaPresetSelect');
  if (!select) return;
  const currentVal = select.value;
  select.innerHTML = '<option value="">-- เลือกหรือสร้าง Preset ใหม่ --</option>';
  if (presets && typeof presets === 'object') {
    Object.keys(presets).forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    });
  }
  const savedLast = localStorage.getItem('meta_last_preset');
  let chosenPresetName = '';
  if (savedLast && presets && presets[savedLast]) {
    chosenPresetName = savedLast;
  } else if (currentVal && presets && presets[currentVal]) {
    chosenPresetName = currentVal;
  }

  if (chosenPresetName) {
    select.value = chosenPresetName;
    if (typeof applyMetaPreset === 'function') {
      applyMetaPreset(chosenPresetName, presets[chosenPresetName]);
    }
  }
}
window.loadMetaPresets = loadMetaPresets;

async function saveMetaPreset() {
  const currentKey = document.getElementById('metaPresetSelect')?.value || '';
  const name = prompt('ระบุชื่อ Preset สำหรับ Meta Auto Post (หรือระบุชื่อเดิมเพื่อบันทึกทับ):', currentKey);
  if (!name || !name.trim()) return;
  const trimmedName = name.trim();

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.meta_presets || {};

  presets[trimmedName] = {
    page_url: document.getElementById('cfg_meta_page_url')?.value || '',
    main_folder: document.getElementById('cfg_meta_main_folder')?.value || '',
    subfolders: document.getElementById('cfg_meta_subfolders')?.value || '',
    video_prefix: document.getElementById('cfg_meta_video_prefix')?.value || 'combined',
    playlist_name: document.getElementById('cfg_meta_playlist')?.value || '',
    start_date: document.getElementById('cfg_meta_start_date')?.value || '',
    start_hour: parseInt(document.getElementById('cfg_meta_start_hour')?.value, 10) || 18,
    delay_min: parseFloat(document.getElementById('cfg_meta_delay_min')?.value) || 5,
    delay_max: parseFloat(document.getElementById('cfg_meta_delay_max')?.value) || 15
  };

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'meta_presets', value: presets })
    });
    loadMetaPresets(presets);
    const select = document.getElementById('metaPresetSelect');
    if (select) select.value = trimmedName;
    localStorage.setItem('meta_last_preset', trimmedName);
    writeConsoleLine(`💾 บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว`, 'success', 'metaConsole');
    if (typeof showToast === 'function') showToast(`บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว!`, 'success');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการบันทึก Preset: ${e.message}`, 'error', 'metaConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.saveMetaPreset = saveMetaPreset;

async function deleteMetaPreset() {
  const select = document.getElementById('metaPresetSelect');
  const currentName = select ? select.value : '';
  if (!currentName) {
    alert('กรุณาเลือก Preset ที่ต้องการลบ');
    return;
  }
  if (!confirm(`ยืนยันการลบ Preset "${currentName}" หรือไม่?`)) return;

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.meta_presets || {};
  delete presets[currentName];

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'meta_presets', value: presets })
    });
    loadMetaPresets(presets);
    localStorage.removeItem('meta_last_preset');
    writeConsoleLine(`🗑️ ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info', 'metaConsole');
    if (typeof showToast === 'function') showToast(`ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการลบ Preset: ${e.message}`, 'error', 'metaConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.deleteMetaPreset = deleteMetaPreset;

async function applyMetaPreset(presetNameOrEvent, presetObj) {
  const select = document.getElementById('metaPresetSelect');
  let currentName = (typeof presetNameOrEvent === 'string' && presetNameOrEvent)
    ? presetNameOrEvent
    : (select ? select.value : '');
  if (!currentName) {
    localStorage.removeItem('meta_last_preset');
    return;
  }

  if (select && select.value !== currentName) {
    select.value = currentName;
  }

  localStorage.setItem('meta_last_preset', currentName);
  let preset = presetObj;
  if (!preset) {
    let currentConfig = {};
    try {
      currentConfig = await jsonFetch('/api/config');
    } catch (e) {
      console.error('Failed to fetch config:', e);
    }
    preset = (currentConfig.meta_presets || {})[currentName];
  }
  if (!preset) return;

  if (document.getElementById('cfg_meta_page_url')) document.getElementById('cfg_meta_page_url').value = preset.page_url || preset.channel_url || '';
  if (document.getElementById('cfg_meta_main_folder')) document.getElementById('cfg_meta_main_folder').value = preset.main_folder || '';
  if (document.getElementById('cfg_meta_subfolders')) document.getElementById('cfg_meta_subfolders').value = preset.subfolders || '';
  if (document.getElementById('cfg_meta_video_prefix')) document.getElementById('cfg_meta_video_prefix').value = preset.video_prefix || 'combined';
  if (document.getElementById('cfg_meta_playlist')) document.getElementById('cfg_meta_playlist').value = preset.playlist_name || '';
  if (document.getElementById('cfg_meta_start_date')) document.getElementById('cfg_meta_start_date').value = preset.start_date || '';
  if (document.getElementById('cfg_meta_start_hour')) {
    const h = preset.start_hour !== undefined ? preset.start_hour : (preset.start_time ? parseInt(preset.start_time.split(':')[0], 10) : 18);
    document.getElementById('cfg_meta_start_hour').value = isNaN(h) ? 18 : h;
  }
  if (document.getElementById('cfg_meta_delay_min')) document.getElementById('cfg_meta_delay_min').value = preset.delay_min !== undefined ? preset.delay_min : 5;
  if (document.getElementById('cfg_meta_delay_max')) document.getElementById('cfg_meta_delay_max').value = preset.delay_max !== undefined ? preset.delay_max : 15;

  const urlDisplay = preset.page_url || preset.channel_url || 'ไม่ได้ระบุ';
  writeConsoleLine(`โหลด Preset "${currentName}" สำเร็จ (URL: ${urlDisplay})`, 'info', 'metaConsole');
  updateTooltips();
}
window.applyMetaPreset = applyMetaPreset;

async function openMetaPageUrl() {
  const url = document.getElementById('cfg_meta_page_url')?.value.trim() || '';
  if (!url) {
    alert('กรุณาระบุลิงก์หน้าเพจ / ช่อง Meta ก่อน');
    return;
  }
  writeConsoleLine(`Meta Auto Post: กำลังเปิดหน้าเว็บ "${url}"...`, 'system', 'metaConsole');
  try {
    const res = await jsonFetch('/api/meta-autopost/open-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    if (res.ok) {
      writeConsoleLine(`[Meta Auto Post] ${res.message || 'เปิดหน้าเว็บสำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Meta Auto Post Error] ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (err) {
    writeConsoleLine(`[Meta Auto Post Error] ${err.message}`, 'error', 'metaConsole');
  }
}

async function scanMetaBatch() {
  const mainFolder = document.getElementById('cfg_meta_main_folder')?.value.trim() || '';
  if (!mainFolder) {
    alert('กรุณาระบุโฟลเดอร์หลัก (Main Target Folder)');
    return;
  }
  const subfoldersStr = document.getElementById('cfg_meta_subfolders')?.value.trim() || '';
  const videoPrefix = document.getElementById('cfg_meta_video_prefix')?.value.trim() || 'combined';
  const playlistName = document.getElementById('cfg_meta_playlist')?.value.trim() || '';
  const startDate = document.getElementById('cfg_meta_start_date')?.value.trim() || '';
  const startHour = parseInt(document.getElementById('cfg_meta_start_hour')?.value, 10) || 18;

  const btn = document.getElementById('btnScanMetaBatch');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('loading');
    const textSpan = btn.querySelector('.btn-text');
    if (textSpan) textSpan.textContent = 'กำลังสแกน...';
  }

  writeConsoleLine(`Meta Auto Post: เริ่มสแกนโฟลเดอร์ "${mainFolder}" (Prefix: "${videoPrefix}", Playlist: "${playlistName || '-'}", เวลา: ${startHour}:xx สุ่มนาที, วันละ 1 โพสต์)...`, 'system', 'metaConsole');

  try {
    const res = await jsonFetch('/api/meta-autopost/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        main_folder: mainFolder,
        subfolders_str: subfoldersStr,
        video_prefix: videoPrefix,
        playlist_name: playlistName,
        start_date: startDate,
        start_hour: startHour
      })
    });

    if (res.ok && Array.isArray(res.items)) {
      metaPostQueue = res.items;
      renderMetaPostQueue();
      writeConsoleLine(`Meta Auto Post: สแกนพบ ${res.items.length} รายการโพสต์ พร้อมจับคู่วิดีโอและ Caption อัตโนมัติ`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`Meta Auto Post Scan Error: ${res.detail || res.message || 'ไม่สามารถสแกนได้'}`, 'error', 'metaConsole');
      alert(`ไม่สามารถสแกนได้: ${res.detail || res.message || 'Unknown error'}`);
    }
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการสแกน: ${e.message}`, 'error', 'metaConsole');
    alert(`เกิดข้อผิดพลาด: ${e.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('loading');
      const textSpan = btn.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🔍 สแกนและจับคู่ข้อมูล (Scan & Auto-Pair)';
    }
  }
}

function updateMetaSelectAllButtonText() {
  const toggleBtn = document.getElementById('toggleAllMetaPostsBtn');
  if (!toggleBtn) return;
  const allChecked = metaPostQueue.length > 0 && metaPostQueue.every(p => p.checked !== false);
  toggleBtn.textContent = allChecked ? 'Deselect All' : 'Select All';
}

function renderMetaPostQueue() {
  const container = document.getElementById('metaPostQueueList');
  const badge = document.getElementById('metaBatchCountBadge');
  if (!container) return;

  const selectedCount = metaPostQueue.filter(p => p.checked !== false).length;
  if (badge) {
    badge.textContent = `${selectedCount} / ${metaPostQueue.length} Posts Selected`;
  }
  updateMetaSelectAllButtonText();

  if (metaPostQueue.length === 0) {
    container.innerHTML = `
      <div id="metaEmptyPlaceholder" style="text-align: center; padding: 40px 20px; color: rgba(255,255,255,0.4); font-size: 0.9rem; border: 1px dashed rgba(255,255,255,0.1); border-radius: 12px;">
        ยังไม่มีข้อมูลโพสต์ — กรุณาเลือกโฟลเดอร์แล้วกด <strong>"🔍 สแกนและจับคู่ข้อมูล"</strong>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  metaPostQueue.forEach((item, index) => {
    const isChecked = item.checked !== false;
    const card = document.createElement('div');
    card.className = 'meta-post-card';
    card.style.cssText = `
      background: ${isChecked ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.01)'};
      border: 1px solid ${isChecked ? 'rgba(24, 119, 242, 0.3)' : 'rgba(255, 255, 255, 0.06)'};
      border-radius: 12px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: all 0.2s ease;
      opacity: ${isChecked ? '1' : '0.45'};
    `;

    const hasVideoBadge = item.has_video
      ? `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3);">🎬 ${item.video_name || 'พบ combined'}</span>`
      : `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3);">❌ ไม่พบวิดีโอ</span>`;

    const hasCaptionBadge = item.has_caption
      ? `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(59, 130, 246, 0.15); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.3);">📝 ${item.caption_file || 'มี Caption'}</span>`
      : `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3);">⚠️ ไม่มี Caption</span>`;

    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 8px;">
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <input type="checkbox" class="meta-item-checkbox" data-index="${index}" ${isChecked ? 'checked' : ''} style="width: 18px; height: 18px; cursor: pointer; accent-color: #1877f2; margin: 0;" />
          <span style="font-weight: bold; color: #8da6ff; font-size: 0.95rem;">#${index + 1} โฟลเดอร์: ${item.subfolder_name || 'Manual Post'}</span>
          ${hasVideoBadge}
          ${hasCaptionBadge}
        </div>
        <button class="delete-post-btn secondary" data-index="${index}" style="padding: 4px 8px; font-size: 0.75rem; border-radius: 6px; color: #ff6b6b; border-color: rgba(255,107,107,0.3); margin: 0;">🗑️ ลบ</button>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <!-- Video Path Field -->
        <div>
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7); display: block; margin-bottom: 4px;">ตำแหน่งไฟล์วิดีโอ (Video Path)</label>
          <div style="display: flex; gap: 6px;">
            <input type="text" class="meta-video-input" data-index="${index}" value="${item.video_path || ''}" placeholder="เลือกหรือวางที่อยู่ไฟล์วิดีโอ..." style="font-size: 0.82rem; padding: 8px 10px; margin-bottom: 0; flex-grow: 1;" />
            <button class="browse-meta-video-btn secondary" data-index="${index}" style="padding: 6px 10px; font-size: 0.78rem; margin-bottom: 0; white-space: nowrap; border-radius: 8px;">Browse</button>
          </div>
        </div>

        <!-- Scheduled DateTime Field -->
        <div>
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7); display: block; margin-bottom: 4px;">📅 กำหนดวัน-เวลาที่โพสต์ (Scheduled Time)</label>
          <input type="datetime-local" class="meta-datetime-input" data-index="${index}" value="${item.scheduled_datetime || ''}" style="font-size: 0.82rem; padding: 8px 10px; margin-bottom: 0; width: 100%;" />
        </div>
      </div>

      <!-- Caption Textarea -->
      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7);">เนื้อหาโพสต์ / Caption</label>
          <span class="char-counter" style="font-size: 0.72rem; color: rgba(255,255,255,0.4);">${(item.caption || '').length} ตัวอักษร</span>
        </div>
        <textarea class="meta-caption-input" data-index="${index}" rows="3" placeholder="ระบุข้อความ Caption สำหรับโพสต์นี้..." style="font-size: 0.85rem; padding: 8px 10px; margin-bottom: 0; width: 100%; border-radius: 8px; line-height: 1.4;">${item.caption || ''}</textarea>
      </div>
    `;

    container.appendChild(card);
  });

  // Attach interactive listeners
  container.querySelectorAll('.meta-item-checkbox').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (metaPostQueue[idx]) {
        metaPostQueue[idx].checked = e.target.checked;
        const card = e.target.closest('.meta-post-card');
        if (card) {
          card.style.opacity = e.target.checked ? '1' : '0.45';
          card.style.background = e.target.checked ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.01)';
          card.style.borderColor = e.target.checked ? 'rgba(24, 119, 242, 0.3)' : 'rgba(255, 255, 255, 0.06)';
        }
        const selectedCount = metaPostQueue.filter(p => p.checked !== false).length;
        if (badge) badge.textContent = `${selectedCount} / ${metaPostQueue.length} Posts Selected`;
        updateMetaSelectAllButtonText();
      }
    });
  });

  container.querySelectorAll('.meta-video-input').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (metaPostQueue[idx]) {
        metaPostQueue[idx].video_path = e.target.value;
        metaPostQueue[idx].has_video = !!e.target.value.trim();
      }
    });
  });

  container.querySelectorAll('.meta-datetime-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (metaPostQueue[idx]) {
        metaPostQueue[idx].scheduled_datetime = e.target.value;
      }
    });
  });

  container.querySelectorAll('.meta-caption-input').forEach(textarea => {
    textarea.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (metaPostQueue[idx]) {
        metaPostQueue[idx].caption = e.target.value;
        metaPostQueue[idx].has_caption = !!e.target.value.trim();
        const card = e.target.closest('.meta-post-card');
        const counter = card ? card.querySelector('.char-counter') : null;
        if (counter) counter.textContent = `${e.target.value.length} ตัวอักษร`;
      }
    });
  });

  container.querySelectorAll('.browse-meta-video-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const idx = parseInt(e.currentTarget.dataset.index, 10);
      try {
        const res = await jsonFetch('/api/utils/browse-file?filter_type=video');
        if (res.ok && res.path) {
          if (metaPostQueue[idx]) {
            metaPostQueue[idx].video_path = res.path;
            metaPostQueue[idx].video_name = res.path.split('/').pop().split('\\\\').pop();
            metaPostQueue[idx].has_video = true;
            renderMetaPostQueue();
          }
        }
      } catch (err) {
        console.error('Browse video error:', err);
      }
    });
  });

  container.querySelectorAll('.delete-post-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.index, 10);
      metaPostQueue.splice(idx, 1);
      renderMetaPostQueue();
    });
  });

  // Update Step Debugger Dropdown
  const stepSelect = document.getElementById('metaStepItemSelect');
  if (stepSelect) {
    const curVal = stepSelect.value;
    stepSelect.innerHTML = '<option value="">-- เลือกรายการจากคิวที่สแกนพบ --</option>';
    metaPostQueue.forEach((item, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = `[#${idx + 1}] ${item.subfolder_name || item.video_name || 'Item'} (${item.scheduled_datetime || 'No Time'})`;
      stepSelect.appendChild(opt);
    });
    if (curVal !== '' && parseInt(curVal, 10) < metaPostQueue.length) {
      stepSelect.value = curVal;
    } else if (metaPostQueue.length > 0) {
      stepSelect.value = "0";
    }
  }
}
function clearMetaBatch() {
  if (metaPostQueue.length > 0) {
    if (!confirm('ต้องการล้างรายการโพสต์ทั้งหมดหรือไม่?')) return;
  }
  metaPostQueue = [];
  renderMetaPostQueue();
  writeConsoleLine('ล้างรายการคิวโพสต์ทั้งหมดแล้ว', 'info', 'metaConsole');
}

async function runMetaAutoPost(btnElement) {
  const presetSelect = document.getElementById('metaPresetSelect');
  const presetVal = presetSelect ? presetSelect.value.trim() : '';
  if (!presetVal) {
    writeConsoleLine(`[Meta Auto Post Error] ❌ กรุณาเลือก Preset ก่อนเริ่มรัน Auto Post`, 'error', 'metaConsole');
    alert('กรุณาเลือก Preset ก่อนเริ่มรัน Auto Post');
    if (presetSelect) presetSelect.focus();
    return;
  }

  const selectedPosts = metaPostQueue.filter(p => p.checked !== false);
  if (selectedPosts.length === 0) {
    alert('ไม่มีรายการโพสต์ที่ถูกเลือก กรุณาติ๊กเลือกอย่างน้อย 1 รายการ');
    return;
  }

  // Check valid video paths
  const missingVideos = selectedPosts.filter(x => !x.video_path);
  if (missingVideos.length > 0) {
    if (!confirm(`มี ${missingVideos.length} รายการที่ยังไม่มีไฟล์วิดีโอ ต้องการดำเนินการต่อหรือไม่?`)) {
      return;
    }
  }

  const targetUrl = document.getElementById('cfg_meta_page_url')?.value.trim() || '';
  if (!targetUrl) {
    writeConsoleLine(`[Meta Auto Post Error] ❌ กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน`, 'error', 'metaConsole');
    alert('กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน');
    return;
  }
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    writeConsoleLine(`[Meta Auto Post Error] ❌ URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https:// (ค่าปัจจุบัน: ${targetUrl})`, 'error', 'metaConsole');
    alert('URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https://');
    return;
  }

  if (btnElement) {
    btnElement.disabled = true;
    btnElement.classList.add('loading');
    const textSpan = btnElement.querySelector('.btn-text');
    if (textSpan) textSpan.textContent = 'กำลังดำเนินการ Auto Post...';
  }

  const progressContainer = document.getElementById('metaProgressContainer');
  const progressBar = document.getElementById('metaProgressBar');
  const progressText = document.getElementById('metaProgressText');

  if (progressContainer) progressContainer.classList.remove('hidden');
  if (progressBar) progressBar.style.width = '0%';
  if (progressText) progressText.textContent = `0% (0/${selectedPosts.length})`;

  const delayMin = parseFloat(document.getElementById('cfg_meta_delay_min')?.value) || 5;
  const delayMax = parseFloat(document.getElementById('cfg_meta_delay_max')?.value) || 15;
  const playlistName = document.getElementById('cfg_meta_playlist')?.value.trim() || '';

  writeConsoleLine(`🚀 เริ่มส่งคำสั่งรัน Meta Auto Post สำหรับ ${selectedPosts.length} รายการที่เลือก (URL: ${targetUrl}, Delay: ${delayMin}s-${delayMax}s, Playlist: ${playlistName || '-'})...`, 'system', 'metaConsole');

  try {
    const res = await jsonFetch('/api/meta-autopost/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        posts: selectedPosts,
        target_url: targetUrl,
        delay_min: delayMin,
        delay_max: delayMax,
        playlist_name: playlistName
      })
    });

    if (res.ok) {
      writeConsoleLine(`[Meta Auto Post] ${res.message || 'เริ่มการทำงาน Auto Post เรียบร้อยแล้ว'}`, 'success', 'metaConsole');
      
      // Start Real-time Progress Polling
      let isDone = false;
      let lastMsg = '';
      while (!isDone) {
        await new Promise(r => setTimeout(r, 1200));
        try {
          const prog = await jsonFetch('/api/meta-autopost/progress');
          if (prog) {
            if (progressBar) progressBar.style.width = `${prog.percent || 0}%`;
            if (progressText) progressText.textContent = `${prog.percent || 0}% (${prog.current || 0}/${prog.total || selectedPosts.length})`;
            if (prog.message && prog.message !== lastMsg) {
              writeConsoleLine(`[Meta Auto Post] ${prog.message}`, prog.status === 'error' ? 'error' : 'info', 'metaConsole');
              lastMsg = prog.message;
            }
            if (prog.status === 'completed' || prog.status === 'error' || prog.status === 'completed_with_errors') {
              isDone = true;
              if (prog.status === 'completed') {
                writeConsoleLine(`🎉 Auto Post ดำเนินการเสร็จสมบูรณ์ทุกรายการ!`, 'success', 'metaConsole');
              } else if (prog.status === 'completed_with_errors') {
                writeConsoleLine(`⚠️ Auto Post สิ้นสุด: ${prog.message}`, 'warning', 'metaConsole');
                if (prog.errors && prog.errors.length > 0) {
                  prog.errors.forEach(err => writeConsoleLine(`- ${err}`, 'error', 'metaConsole'));
                }
              } else if (prog.status === 'error') {
                writeConsoleLine(`❌ Auto Post เกิดข้อผิดพลาด: ${prog.message}`, 'error', 'metaConsole');
              }
            }
          }
        } catch (pollErr) {
          console.warn('Poll progress error:', pollErr);
        }
      }
    } else {
      writeConsoleLine(`[Meta Auto Post Error] ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Meta Auto Post Error] ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btnElement) {
      btnElement.disabled = false;
      btnElement.classList.remove('loading');
      const textSpan = btnElement.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🚀 เริ่มรัน Auto Post ตามคิว';
    }
  }
}

let isMetaAutoPostStopping = false;

async function stopMetaAutoPost(btnElement) {
  if (isMetaAutoPostStopping) return;
  isMetaAutoPostStopping = true;
  writeConsoleLine(`[Meta Auto Post] 🛑 กำลังส่งคำสั่ง Force Stop เพื่อหยุดทุกกระบวนการ...`, 'warning', 'metaConsole');
  if (btnElement) btnElement.disabled = true;

  try {
    const res = await jsonFetch('/api/meta-autopost/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    writeConsoleLine(`[Meta Auto Post] 🛑 ${res.message || 'สั่ง Force Stop สำเร็จ'}`, 'error', 'metaConsole');
  } catch (err) {
    writeConsoleLine(`[Meta Auto Post] 🛑 Force Stop Call: ${err.message}`, 'error', 'metaConsole');
  } finally {
    const runBtn = document.getElementById('runMetaAutoPostBtn');
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.classList.remove('loading');
      const textSpan = runBtn.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🚀 เริ่มรัน Auto Post ตามคิว';
    }
    if (btnElement) btnElement.disabled = false;
    isMetaAutoPostStopping = false;
  }
}

// --- Manual Step-by-Step Controller Functions ---
function getActiveMetaStepItem() {
  const stepSelect = document.getElementById('metaStepItemSelect');
  const selVal = stepSelect ? stepSelect.value : '';
  if (selVal !== '' && !isNaN(parseInt(selVal, 10))) {
    const idx = parseInt(selVal, 10);
    if (metaPostQueue[idx]) return metaPostQueue[idx];
  }
  return metaPostQueue.find(it => it.checked !== false) || metaPostQueue[0] || null;
}

async function runMetaStep1(btn) {
  const presetSelect = document.getElementById('metaPresetSelect');
  const presetVal = presetSelect ? presetSelect.value.trim() : '';
  if (!presetVal) {
    writeConsoleLine(`[Step 1 Error] ❌ กรุณาเลือก Preset ก่อนเริ่มทำงาน`, 'error', 'metaConsole');
    alert('กรุณาเลือก Preset ก่อนเริ่มทำงาน');
    if (presetSelect) presetSelect.focus();
    return;
  }
  const targetUrl = document.getElementById('cfg_meta_page_url')?.value.trim() || '';
  if (!targetUrl) {
    writeConsoleLine(`[Step 1 Error] ❌ กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน`, 'error', 'metaConsole');
    alert('กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน');
    return;
  }
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    writeConsoleLine(`[Step 1 Error] ❌ URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https:// (ค่าปัจจุบัน: ${targetUrl})`, 'error', 'metaConsole');
    alert('URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https://');
    return;
  }
  writeConsoleLine(`[Step 1] 🌐 กำลังเปิด Composer URL: ${targetUrl}...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/open-composer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 1] ✅ ${res.message || 'เปิดหน้าต่าง Create reel สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 1 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 1 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep2(btn) {
  const item = getActiveMetaStepItem();
  if (!item || !item.video_path) {
    writeConsoleLine(`[Step 2 Error] ❌ กรุณาสแกนหรือเลือกรายการที่มีไฟล์วิดีโอก่อน`, 'error', 'metaConsole');
    alert('ไม่พบไฟล์วิดีโอของรายการที่เลือก กรุณาตรวจสอบหรือสแกนใหม่');
    return;
  }
  writeConsoleLine(`[Step 2] 📤 กำลังกด Add video และส่งไฟล์ผ่าน Dialog: ${item.video_name || item.video_path}`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/upload-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_path: item.video_path })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 2] ✅ ${res.message || 'อัปโหลดวิดีโอสำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 2 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 2 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep3(btn) {
  const item = getActiveMetaStepItem();
  const caption = item ? (item.caption || '') : '';
  writeConsoleLine(`[Step 3] 📝 กำลังวาง Caption (${caption.length} ตัวอักษร) ลงในกล่อง Description...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/insert-caption', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption: caption })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 3] ✅ ${res.message || 'วาง Caption สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 3 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 3 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep4(btn) {
  writeConsoleLine(`[Step 4] 🔀 กำลังตรวจสอบสถานะและคลิกแท็บ Share ด้านบนเพื่อเข้าสู่ Step 3...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/click-share-tab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeout: 60.0 })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 4] ✅ ${res.message || 'เข้าสู่ Step 3 (Share) สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 4 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 4 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep5(btn) {
  const item = getActiveMetaStepItem();
  const dtStr = item ? (item.scheduled_datetime || '') : '';
  writeConsoleLine(`[Step 5] ⏰ กำลังเลือก Schedule และใส่วันที่/เวลา (${dtStr || 'Default'})...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/set-schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduled_datetime: dtStr })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 5] ✅ ${res.message || 'ตั้งค่า Schedule สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 5 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 5 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep6(btn) {
  writeConsoleLine(`[Step 6] 🚀 กำลังคลิกปุ่ม Schedule (ขวาล่าง) เพื่อยืนยันการโพสต์...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/submit-schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    if (res.ok) {
      writeConsoleLine(`[Step 6] ✅ ${res.message || 'กดยืนยัน Schedule สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 6 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 6 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runMetaStep7(btn) {
  const presetSelect = document.getElementById('metaPresetSelect');
  const presetVal = presetSelect ? presetSelect.value.trim() : '';
  if (!presetVal) {
    writeConsoleLine(`[Step 7 Error] ❌ กรุณาเลือก Preset ก่อนเริ่มทำงาน`, 'error', 'metaConsole');
    alert('กรุณาเลือก Preset ก่อนเริ่มทำงาน');
    if (presetSelect) presetSelect.focus();
    return;
  }
  const targetUrl = document.getElementById('cfg_meta_page_url')?.value.trim() || '';
  if (!targetUrl) {
    writeConsoleLine(`[Step 7 Error] ❌ กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน`, 'error', 'metaConsole');
    alert('กรุณาระบุ URL ของเพจในช่องหรือเลือก Preset ที่บันทึกไว้ก่อน');
    return;
  }
  writeConsoleLine(`[Step 7] 📅 กำลังเปิดหน้า Scheduled Posts สำหรับเพจนี้...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/meta-autopost/step/view-scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: targetUrl })
    });
    if (res.ok) {
      writeConsoleLine(`[Step 7] ✅ ${res.message || 'เปิดหน้า Scheduled Posts สำเร็จ'}`, 'success', 'metaConsole');
    } else {
      writeConsoleLine(`[Step 7 Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Step 7 Error] ❌ ${e.message}`, 'error', 'metaConsole');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Expose globally to ensure onclick handlers work immediately
window.runMetaStep1 = runMetaStep1;
window.runMetaStep2 = runMetaStep2;
window.runMetaStep3 = runMetaStep3;
window.runMetaStep4 = runMetaStep4;
window.runMetaStep5 = runMetaStep5;
window.runMetaStep6 = runMetaStep6;
window.runMetaStep7 = runMetaStep7;

function initMetaAutoPostListeners() {
  const openUrlBtn = document.getElementById('btnOpenMetaPageUrl');
  if (openUrlBtn) openUrlBtn.addEventListener('click', openMetaPageUrl);

  const browseMainBtn = document.getElementById('browseMetaMainFolderBtn');
  if (browseMainBtn) {
    browseMainBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          const input = document.getElementById('cfg_meta_main_folder');
          if (input) input.value = res.path;
          updateTooltips();
        }
      } catch (err) {
        console.error('Browse meta main folder error:', err);
      }
    });
  }

  const savePresetBtn = document.getElementById('saveMetaPresetBtn');
  if (savePresetBtn) savePresetBtn.addEventListener('click', saveMetaPreset);

  const deletePresetBtn = document.getElementById('deleteMetaPresetBtn');
  if (deletePresetBtn) deletePresetBtn.addEventListener('click', deleteMetaPreset);

  const presetSelect = document.getElementById('metaPresetSelect');
  if (presetSelect) presetSelect.addEventListener('change', applyMetaPreset);

  const scanBtn = document.getElementById('btnScanMetaBatch');
  if (scanBtn) scanBtn.addEventListener('click', scanMetaBatch);

  const clearBtn = document.getElementById('btnClearMetaBatch');
  if (clearBtn) clearBtn.addEventListener('click', clearMetaBatch);

  const toggleAllBtn = document.getElementById('toggleAllMetaPostsBtn');
  if (toggleAllBtn) {
    toggleAllBtn.addEventListener('click', () => {
      const allChecked = metaPostQueue.length > 0 && metaPostQueue.every(p => p.checked !== false);
      metaPostQueue.forEach(p => p.checked = !allChecked);
      renderMetaPostQueue();
    });
  }

  const runBtn = document.getElementById('runMetaAutoPostBtn');
  if (runBtn) runBtn.addEventListener('click', (e) => runMetaAutoPost(e.currentTarget));

  const forceStopBtn = document.getElementById('btnMetaForceStop');
  if (forceStopBtn) forceStopBtn.addEventListener('click', (e) => stopMetaAutoPost(e.currentTarget));

  // Step-by-Step Manual Controller Buttons
  const step1Btn = document.getElementById('btnMetaStep1');
  if (step1Btn) step1Btn.addEventListener('click', (e) => runMetaStep1(e.currentTarget));

  const step2Btn = document.getElementById('btnMetaStep2');
  if (step2Btn) step2Btn.addEventListener('click', (e) => runMetaStep2(e.currentTarget));

  const step3Btn = document.getElementById('btnMetaStep3');
  if (step3Btn) step3Btn.addEventListener('click', (e) => runMetaStep3(e.currentTarget));

  const step4Btn = document.getElementById('btnMetaStep4');
  if (step4Btn) step4Btn.addEventListener('click', (e) => runMetaStep4(e.currentTarget));

  const step5Btn = document.getElementById('btnMetaStep5');
  if (step5Btn) step5Btn.addEventListener('click', (e) => runMetaStep5(e.currentTarget));

  const step6Btn = document.getElementById('btnMetaStep6');
  if (step6Btn) step6Btn.addEventListener('click', (e) => runMetaStep6(e.currentTarget));

  const step7Btn = document.getElementById('btnMetaStep7');
  if (step7Btn) step7Btn.addEventListener('click', (e) => runMetaStep7(e.currentTarget));

  // Scheduled Posts Management Listener
  const deleteTopScheduledBtn = document.getElementById('btnMetaDeleteTopScheduled');
  if (deleteTopScheduledBtn) {
    deleteTopScheduledBtn.addEventListener('click', (e) => executeMetaDeleteScheduled(0, e.currentTarget));
  }

  // Date Input Debugger Listeners (Calendar Mode)
  const debugStep1Btn = document.getElementById('btnMetaDebugStep1');
  if (debugStep1Btn) debugStep1Btn.addEventListener('click', (e) => executeMetaDateDebugStep('open_calendar', e.currentTarget));

  const debugStep2Btn = document.getElementById('btnMetaDebugStep2');
  if (debugStep2Btn) debugStep2Btn.addEventListener('click', (e) => executeMetaDateDebugStep('click_next_month', e.currentTarget));

  const debugStep3Btn = document.getElementById('btnMetaDebugStep3');
  if (debugStep3Btn) debugStep3Btn.addEventListener('click', (e) => executeMetaDateDebugStep('pick_day', e.currentTarget));

  const debugStep4Btn = document.getElementById('btnMetaDebugStep4');
  if (debugStep4Btn) debugStep4Btn.addEventListener('click', (e) => executeMetaDateDebugStep('verify', e.currentTarget));

  const debugStepAllBtn = document.getElementById('btnMetaDebugStepAll');
  if (debugStepAllBtn) debugStepAllBtn.addEventListener('click', (e) => executeMetaDateDebugStep('calendar_full_flow', e.currentTarget));

  const clearConsoleBtn = document.getElementById('clearMetaConsoleBtn');
  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      const consoleBox = document.getElementById('metaConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }
}

async function executeMetaDeleteScheduled(index = 0, btn = null) {
  const result = await Swal.fire({
    title: 'ยืนยันการลบวิดีโอ?',
    text: 'ระบบจะตรวจสอบแท็บ Scheduled และทำการลบวิดีโอบนสุดออกจากระบบ Meta อย่างถาวร',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#ef4444',
    cancelButtonColor: '#4b5563',
    confirmButtonText: 'ใช่, ลบเลย',
    cancelButtonText: 'ยกเลิก'
  });

  if (!result.isConfirmed) return;

  writeConsoleLine(`[Meta Delete] ⏳ กำลังตรวจสอบแท็บ Scheduled และเริ่มกระบวนการลบ...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;

  try {
    const res = await jsonFetch('/api/meta-autopost/delete-scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index: index })
    });

    if (res.ok) {
      writeConsoleLine(`[Meta Delete] ✅ ${res.message || 'ลบวิดีโอสำเร็จเรียบร้อย'}`, 'success', 'metaConsole');
      Swal.fire('สำเร็จ!', res.message || 'ลบวิดีโอบนสุดในหน้า Scheduled สำเร็จ', 'success');
    } else {
      writeConsoleLine(`[Meta Delete] ❌ เกิดข้อผิดพลาด: ${res.detail || 'ไม่สามารถลบได้'}`, 'error', 'metaConsole');
      Swal.fire('เกิดข้อผิดพลาด', res.detail || 'ไม่สามารถลบวิดีโอได้', 'error');
    }
  } catch (err) {
    writeConsoleLine(`[Meta Delete] ❌ ข้อผิดพลาดเครือข่าย: ${err.message}`, 'error', 'metaConsole');
    Swal.fire('ข้อผิดพลาด', err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function executeMetaDateDebugStep(stepName, btn) {
  const dateInput = document.getElementById('metaDebugDateVal');
  const platformSelect = document.getElementById('metaDebugPlatformIdx');
  const dateVal = (dateInput ? dateInput.value : '1/10/2026').trim();
  const platformIdx = (platformSelect ? platformSelect.value : 'all').trim();

  writeConsoleLine(`[Date Debug] ⏳ กำลังรัน: ${stepName} (Date: ${dateVal}, Platform: ${platformIdx})...`, 'system', 'metaConsole');
  if (btn) btn.disabled = true;

  try {
    const res = await jsonFetch('/api/meta-autopost/debug/date-step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: stepName, date_val: dateVal, platform_idx: platformIdx })
    });

    if (res.ok) {
      if (res.data && res.data.skipped) {
        writeConsoleLine(`[Date Debug] ℹ️ ${res.message || 'ไม่มีช่อง Instagram -> ข้ามไปกดปุ่ม Schedule ได้เลย'}`, 'info', 'metaConsole');
        showToast(res.message || 'ไม่มีช่อง IG -> ข้ามไปกดปุ่ม Schedule ได้เลย', 'info');
      } else {
        writeConsoleLine(`[Date Debug] ✅ ${res.message || 'สำเร็จ'}`, 'success', 'metaConsole');
        showToast(`Date Debug: ${res.message || 'สำเร็จ'}`, 'success');
      }
      if (res.data && res.data.results) {
        res.data.results.forEach(r => {
          writeConsoleLine(`  -> Platform #${r.idx !== undefined ? r.idx : r.platform_idx}: ${JSON.stringify(r)}`, 'info', 'metaConsole');
        });
      }
      if (res.data && res.data.final_values) {
        writeConsoleLine(`  -> Final Inputs: ${JSON.stringify(res.data.final_values)}`, 'info', 'metaConsole');
      }
    } else {
      writeConsoleLine(`[Date Debug Error] ❌ ${res.detail || res.message}`, 'error', 'metaConsole');
      showToast(res.detail || 'เกิดข้อผิดพลาด', 'error');
    }
  } catch (err) {
    writeConsoleLine(`[Date Debug Exception] ❌ ${err.message}`, 'error', 'metaConsole');
    showToast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.executeMetaDateDebugStep = executeMetaDateDebugStep;

// --- Facebook Auto Post Logic ---
let facebookPostQueue = [];

function loadFacebookPresets(presets) {
  const select = document.getElementById('facebookPresetSelect');
  if (!select) return;
  const currentVal = select.value;
  select.innerHTML = '<option value="">-- เลือกหรือสร้าง Preset ใหม่ --</option>';
  if (presets && typeof presets === 'object') {
    Object.keys(presets).forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    });
  }
  const savedLast = localStorage.getItem('facebook_last_preset');
  let chosenPresetName = '';
  if (savedLast && presets && presets[savedLast]) {
    chosenPresetName = savedLast;
  } else if (currentVal && presets && presets[currentVal]) {
    chosenPresetName = currentVal;
  }

  if (chosenPresetName) {
    select.value = chosenPresetName;
    if (typeof applyFacebookPreset === 'function') {
      applyFacebookPreset(chosenPresetName, presets[chosenPresetName]);
    }
  }
}
window.loadFacebookPresets = loadFacebookPresets;

function updateFacebookFolderModeUI() {
  const modeSelect = document.getElementById('cfg_facebook_folder_mode');
  const mode = modeSelect ? modeSelect.value : 'generic';
  const prefixGroup = document.getElementById('group_facebook_video_prefix');
  const prefixLabel = document.getElementById('lbl_facebook_video_prefix');
  const prefixHint = document.getElementById('hint_facebook_video_prefix');
  const prefixInput = document.getElementById('cfg_facebook_video_prefix');
  const subfoldersGrid = document.getElementById('facebook_subfolders_grid');
  const subfoldersLabel = document.getElementById('lbl_facebook_subfolders');
  const subfoldersHint = document.getElementById('hint_facebook_subfolders');
  const subfoldersInput = document.getElementById('cfg_facebook_subfolders');
  const mainFolderInput = document.getElementById('cfg_facebook_main_folder');

  if (prefixGroup) prefixGroup.style.display = '';
  if (subfoldersGrid) subfoldersGrid.style.gridTemplateColumns = '1fr 1fr';

  if (mode === 'lakorn') {
    if (subfoldersLabel) subfoldersLabel.textContent = '📁 เลขตอนละครที่ต้องการรัน (Story / Folder)';
    if (subfoldersHint) subfoldersHint.textContent = 'ระบุเลขโฟลเดอร์ตอน เช่น 21 หรือ 21, 22 (เว้นว่าง = ทุกตอน)';
    if (subfoldersInput) subfoldersInput.placeholder = 'เช่น 21 หรือ 21, 22';
    if (prefixLabel) prefixLabel.textContent = '🎬 เลข EP ย่อยที่ต้องการดึง (EP Selection)';
    if (prefixHint) prefixHint.textContent = 'ระบุเลข EP เช่น 1-3, 1, 2 (เว้นว่าง = ดึงทุก EP ในตอน)';
    if (prefixInput) {
      prefixInput.placeholder = 'เช่น 1-3 หรือเว้นว่างเพื่อดึงทั้งหมด';
      if (prefixInput.value.trim().toLowerCase() === 'combined') {
        prefixInput.value = '';
      }
    }
    if (mainFolderInput && !mainFolderInput.value.trim()) {
      mainFolderInput.placeholder = 'เช่น /Users/.../Channels/2 - ผักกาดการละคร - ละครไทย';
    }
  } else {
    if (subfoldersLabel) subfoldersLabel.textContent = 'โฟลเดอร์ย่อยที่ต้องการรัน (Sub folders)';
    if (subfoldersHint) subfoldersHint.textContent = 'เช่น 1-10, 15, 20-25 (เว้นว่าง = ทุกโฟลเดอร์)';
    if (subfoldersInput) subfoldersInput.placeholder = 'เช่น 1-10 หรือเว้นว่างเพื่อดึงทั้งหมด';
    if (prefixLabel) prefixLabel.textContent = 'คำนำหน้าชื่อวิดีโอ (Video Prefix)';
    if (prefixHint) prefixHint.textContent = 'ขึ้นต้นด้วยคำนี้เพื่อจับคู่วิดีโอ (ค่าเริ่มต้น: combined)';
    if (prefixInput) {
      prefixInput.placeholder = 'เช่น combined หรือ final';
      if (!prefixInput.value.trim()) {
        prefixInput.value = 'combined';
      }
    }
    if (mainFolderInput && !mainFolderInput.value.trim()) {
      mainFolderInput.placeholder = 'เช่น /Users/litar/Downloads/facebook_videos_batch';
    }
  }
}
window.updateFacebookFolderModeUI = updateFacebookFolderModeUI;

async function saveFacebookPreset() {
  const currentKey = document.getElementById('facebookPresetSelect')?.value || '';
  const name = prompt('ระบุชื่อ Preset สำหรับ Facebook Auto Post (หรือระบุชื่อเดิมเพื่อบันทึกทับ):', currentKey);
  if (!name || !name.trim()) return;
  const trimmedName = name.trim();

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.facebook_presets || {};

  const curFolderMode = document.getElementById('cfg_facebook_folder_mode')?.value || 'generic';
  const rawPrefix = document.getElementById('cfg_facebook_video_prefix')?.value;
  const resolvedPrefix = rawPrefix !== undefined ? rawPrefix.trim() : (curFolderMode === 'lakorn' ? '' : 'combined');

  presets[trimmedName] = {
    folder_mode: curFolderMode,
    page_url: document.getElementById('cfg_facebook_page_url')?.value || '',
    main_folder: document.getElementById('cfg_facebook_main_folder')?.value || '',
    subfolders: document.getElementById('cfg_facebook_subfolders')?.value || '',
    video_prefix: resolvedPrefix,
    start_date: document.getElementById('cfg_facebook_start_date')?.value || '',
    start_hour: parseInt(document.getElementById('cfg_facebook_start_hour')?.value, 10) || 18,
    delay_min: parseFloat(document.getElementById('cfg_facebook_delay_min')?.value) || 5,
    delay_max: parseFloat(document.getElementById('cfg_facebook_delay_max')?.value) || 15
  };

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'facebook_presets', value: presets })
    });
    loadFacebookPresets(presets);
    const select = document.getElementById('facebookPresetSelect');
    if (select) select.value = trimmedName;
    localStorage.setItem('facebook_last_preset', trimmedName);
    writeConsoleLine(`💾 บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว`, 'success', 'facebookConsole');
    if (typeof showToast === 'function') showToast(`บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว!`, 'success');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการบันทึก Preset: ${e.message}`, 'error', 'facebookConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.saveFacebookPreset = saveFacebookPreset;

async function deleteFacebookPreset() {
  const select = document.getElementById('facebookPresetSelect');
  const currentName = select ? select.value : '';
  if (!currentName) {
    alert('กรุณาเลือก Preset ที่ต้องการลบ');
    return;
  }
  if (!confirm(`ยืนยันการลบ Preset "${currentName}" หรือไม่?`)) return;

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.facebook_presets || {};
  delete presets[currentName];

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'facebook_presets', value: presets })
    });
    loadFacebookPresets(presets);
    localStorage.removeItem('facebook_last_preset');
    writeConsoleLine(`🗑️ ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info', 'facebookConsole');
    if (typeof showToast === 'function') showToast(`ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการลบ Preset: ${e.message}`, 'error', 'facebookConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.deleteFacebookPreset = deleteFacebookPreset;

async function applyFacebookPreset(presetNameOrEvent, presetObj) {
  const select = document.getElementById('facebookPresetSelect');
  let currentName = (typeof presetNameOrEvent === 'string' && presetNameOrEvent)
    ? presetNameOrEvent
    : (select ? select.value : '');
  
  if (!currentName) {
    localStorage.removeItem('facebook_last_preset');
    return;
  }

  if (select && select.value !== currentName) {
    select.value = currentName;
  }

  localStorage.setItem('facebook_last_preset', currentName);

  let preset = presetObj;
  if (!preset) {
    let currentConfig = {};
    try {
      currentConfig = await jsonFetch('/api/config');
    } catch (e) {
      console.error('Failed to fetch config:', e);
    }
    preset = (currentConfig.facebook_presets || currentConfig.meta_presets || {})[currentName];
  }
  if (!preset) return;

  if (document.getElementById('cfg_facebook_page_url')) document.getElementById('cfg_facebook_page_url').value = preset.page_url || preset.channel_url || '';
  if (document.getElementById('cfg_facebook_main_folder')) document.getElementById('cfg_facebook_main_folder').value = preset.main_folder || '';
  if (document.getElementById('cfg_facebook_subfolders')) document.getElementById('cfg_facebook_subfolders').value = preset.subfolders || '';
  let mode = preset.folder_mode;
  if (!mode) {
    const mf = (preset.main_folder || '').toLowerCase();
    if (mf.includes('ละคร') || mf.includes('lakorn')) {
      mode = 'lakorn';
    } else {
      mode = 'generic';
    }
  }
  if (document.getElementById('cfg_facebook_folder_mode')) {
    document.getElementById('cfg_facebook_folder_mode').value = mode;
    updateFacebookFolderModeUI();
  }
  if (document.getElementById('cfg_facebook_video_prefix')) {
    const defaultPrefix = (mode === 'lakorn') ? '' : 'combined';
    document.getElementById('cfg_facebook_video_prefix').value = (preset.video_prefix !== undefined && preset.video_prefix !== null) ? preset.video_prefix : defaultPrefix;
  }
  if (document.getElementById('cfg_facebook_start_date')) document.getElementById('cfg_facebook_start_date').value = preset.start_date || '';
  if (document.getElementById('cfg_facebook_start_hour')) {
    const h = preset.start_hour !== undefined ? preset.start_hour : (preset.start_time ? parseInt(preset.start_time.split(':')[0], 10) : 18);
    document.getElementById('cfg_facebook_start_hour').value = isNaN(h) ? 18 : h;
  }
  if (document.getElementById('cfg_facebook_delay_min')) document.getElementById('cfg_facebook_delay_min').value = preset.delay_min !== undefined ? preset.delay_min : 5;
  if (document.getElementById('cfg_facebook_delay_max')) document.getElementById('cfg_facebook_delay_max').value = preset.delay_max !== undefined ? preset.delay_max : 15;

  const urlDisplay = preset.page_url || preset.channel_url || 'ไม่ได้ระบุ';
  writeConsoleLine(`โหลด Preset "${currentName}" สำเร็จ (URL: ${urlDisplay})`, 'info', 'facebookConsole');
  updateTooltips();
}
window.applyFacebookPreset = applyFacebookPreset;

async function openFacebookPageUrl() {
  const url = document.getElementById('cfg_facebook_page_url')?.value.trim() || '';
  if (!url) {
    alert('กรุณาระบุลิงก์หน้าเพจ Facebook ก่อน');
    return;
  }
  writeConsoleLine(`Facebook Auto Post: กำลังเปิดหน้าเว็บ "${url}"...`, 'system', 'facebookConsole');
  try {
    const res = await jsonFetch('/api/facebook-autopost/open-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    if (res.ok) {
      writeConsoleLine(`[Facebook Auto Post] ${res.message || 'เปิดหน้าเว็บสำเร็จ'}`, 'success', 'facebookConsole');
    } else {
      writeConsoleLine(`[Facebook Auto Post Error] ${res.detail || res.message}`, 'error', 'facebookConsole');
    }
  } catch (err) {
    writeConsoleLine(`[Facebook Auto Post Error] ${err.message}`, 'error', 'facebookConsole');
  }
}

async function scanFacebookBatch() {
  const mainFolder = document.getElementById('cfg_facebook_main_folder')?.value.trim() || '';
  if (!mainFolder) {
    alert('กรุณาระบุโฟลเดอร์หลัก (Main Target Folder)');
    return;
  }
  const subfoldersStr = document.getElementById('cfg_facebook_subfolders')?.value.trim() || '';
  const videoPrefix = (document.getElementById('cfg_facebook_video_prefix')?.value ?? 'combined').trim();
  const startDate = document.getElementById('cfg_facebook_start_date')?.value.trim() || '';
  const startHour = parseInt(document.getElementById('cfg_facebook_start_hour')?.value, 10) || 18;

  const btn = document.getElementById('btnScanFacebookBatch');
  if (btn) {
    btn.disabled = true;
    btn.classList.add('loading');
    const textSpan = btn.querySelector('.btn-text');
    if (textSpan) textSpan.textContent = 'กำลังสแกน...';
  }

  const folderMode = document.getElementById('cfg_facebook_folder_mode')?.value || 'generic';
  const modeLabel = folderMode === 'lakorn' ? 'โหมดโปรเจคละคร (10 - Final, 8 - Affiliate, 9 - Caption)' : `Prefix: "${videoPrefix}"`;
  writeConsoleLine(`Facebook Auto Post: เริ่มสแกนโฟลเดอร์ "${mainFolder}" (${modeLabel}, เวลา: ${startHour}:xx สุ่มนาที, วันละ 1 โพสต์)...`, 'system', 'facebookConsole');

  try {
    const res = await jsonFetch('/api/facebook-autopost/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        main_folder: mainFolder,
        subfolders_str: subfoldersStr,
        video_prefix: videoPrefix,
        start_date: startDate,
        start_hour: startHour,
        folder_mode: folderMode
      })
    });

    if (res.ok && Array.isArray(res.items)) {
      facebookPostQueue = res.items;
      renderFacebookPostQueue();

      const missingAff = res.items.filter(it => !it.has_affiliate_url || !it.affiliate_url);
      if (missingAff.length > 0) {
        const folderList = missingAff.map(x => '• ' + (x.subfolder_name || 'Item')).slice(0, 8).join('\n');
        writeConsoleLine(`⚠️ แจ้งเตือนการสแกน: ตรวจพบ ${missingAff.length} รายการที่ไม่มีไฟล์ Affiliate Link.md (ระบบยกเลิกติ๊กเลือกรายการเหล่านี้ และจะไม่สามารถโพสต์ได้จนกว่าจะมีไฟล์ครบ)`, 'warning', 'facebookConsole');
        alert(`⚠️ ตรวจพบ ${missingAff.length} รายการที่ไม่มีไฟล์ Affiliate Link.md:\n\n${folderList}\n\n⛔ รายการที่ไม่มี Affiliate Link จะถูกยกเลิกการเลือก และจะไม่สามารถกดโพสต์ได้จนกว่าจะมีไฟล์ครบถ้วน`);
      } else {
        writeConsoleLine(`Facebook Auto Post: สแกนพบ ${res.items.length} รายการโพสต์ พร้อมจับคู่วิดีโอ, Caption และ Affiliate Link ครบถ้วน 100%`, 'success', 'facebookConsole');
      }
    } else {
      writeConsoleLine(`Facebook Auto Post Scan Error: ${res.detail || res.message || 'ไม่สามารถสแกนได้'}`, 'error', 'facebookConsole');
      alert(`ไม่สามารถสแกนได้: ${res.detail || res.message || 'Unknown error'}`);
    }
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการสแกน: ${e.message}`, 'error', 'facebookConsole');
    alert(`เกิดข้อผิดพลาด: ${e.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('loading');
      const textSpan = btn.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🔍 สแกนและจับคู่ข้อมูล (Scan & Auto-Pair)';
    }
  }
}

function updateFacebookSelectAllButtonText() {
  const toggleBtn = document.getElementById('toggleAllFacebookPostsBtn');
  if (!toggleBtn) return;
  const allChecked = facebookPostQueue.length > 0 && facebookPostQueue.every(p => p.checked !== false);
  toggleBtn.textContent = allChecked ? 'Deselect All' : 'Select All';
}

function renderFacebookPostQueue() {
  const container = document.getElementById('facebookPostQueueList');
  const badge = document.getElementById('facebookBatchCountBadge');
  if (!container) return;

  const selectedCount = facebookPostQueue.filter(p => p.checked !== false).length;
  if (badge) {
    badge.textContent = `${selectedCount} / ${facebookPostQueue.length} Posts Selected`;
  }
  updateFacebookSelectAllButtonText();

  if (facebookPostQueue.length === 0) {
    container.innerHTML = `
      <div id="facebookEmptyPlaceholder" style="text-align: center; padding: 40px 20px; color: rgba(255,255,255,0.4); font-size: 0.9rem; border: 1px dashed rgba(255,255,255,0.1); border-radius: 12px;">
        ยังไม่มีข้อมูลโพสต์ — กรุณาเลือกโฟลเดอร์แล้วกด <strong>"🔍 สแกนและจับคู่ข้อมูล"</strong>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  facebookPostQueue.forEach((item, index) => {
    const isChecked = item.checked !== false;
    const card = document.createElement('div');
    card.className = 'facebook-post-card';
    card.style.cssText = `
      background: ${!item.has_affiliate_url ? 'rgba(239, 68, 68, 0.04)' : (isChecked ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.01)')};
      border: 1px solid ${!item.has_affiliate_url ? 'rgba(239, 68, 68, 0.5)' : (isChecked ? 'rgba(24, 119, 242, 0.3)' : 'rgba(255, 255, 255, 0.06)')};
      border-radius: 12px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: all 0.2s ease;
      opacity: ${isChecked ? '1' : '0.45'};
    `;

    const hasVideoBadge = item.has_video
      ? `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3);">🎬 ${item.video_name || 'พบ video'}</span>`
      : `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3);">❌ ไม่พบวิดีโอ</span>`;

    const hasCaptionBadge = item.has_caption
      ? `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(59, 130, 246, 0.15); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.3);">📝 ${item.caption_file || 'มี Caption'}</span>`
      : `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3);">⚠️ ไม่มี Caption</span>`;

    const hasAffiliateBadge = item.has_affiliate_url
      ? `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3);">🛍️ ${item.affiliate_file || 'มี Affiliate Link'}</span>`
      : `<span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.25); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.5); font-weight: bold;">❌ ไม่มี Affiliate Link.md</span>`;

    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 8px;">
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span style="font-weight: bold; color: #8da6ff; font-size: 0.95rem;">#${index + 1} โฟลเดอร์: ${item.subfolder_name || 'Manual Post'}</span>
          ${hasVideoBadge}
          ${hasCaptionBadge}
          ${hasAffiliateBadge}
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div>
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7); display: block; margin-bottom: 4px;">ตำแหน่งไฟล์วิดีโอ (Video Path)</label>
          <input type="text" class="facebook-video-input" data-index="${index}" value="${item.video_path || ''}" placeholder="เลือกหรือวางที่อยู่ไฟล์วิดีโอ..." style="font-size: 0.82rem; padding: 8px 10px; margin-bottom: 0; width: 100%;" />
        </div>

        <div>
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7); display: block; margin-bottom: 4px;">📅 กำหนดวัน-เวลาที่โพสต์ (Scheduled Time)</label>
          <input type="datetime-local" class="facebook-datetime-input" data-index="${index}" value="${item.scheduled_datetime || ''}" style="font-size: 0.82rem; padding: 8px 10px; margin-bottom: 0; width: 100%;" />
        </div>
      </div>

      <div>
        <label style="font-size: 0.78rem; color: ${item.has_affiliate_url ? 'rgba(255,255,255,0.7)' : '#ff8585'}; display: block; margin-bottom: 4px;">
          🛍️ ลิงก์สินค้า Affiliate (${item.affiliate_file ? 'อ่านจาก ' + item.affiliate_file : 'อ่านจาก Affiliate Link.md'}) ${item.has_affiliate_url ? '' : '<strong style="color: #ff4d4f;">— ⚠️ ไม่มีไฟล์นี้ จะไม่สามารถโพสต์ได้</strong>'}
        </label>
        <input type="text" class="facebook-affiliate-input" data-index="${index}" value="${item.affiliate_url || ''}" placeholder="ระบุหรือวางลิงก์ Affiliate (จำเป็นต้องมีเพื่อโพสต์)..." style="font-size: 0.82rem; padding: 8px 10px; margin-bottom: 0; width: 100%; border: 1px solid ${item.has_affiliate_url ? 'rgba(255,255,255,0.1)' : 'rgba(239, 68, 68, 0.6)'}; background: ${item.has_affiliate_url ? 'rgba(0,0,0,0.2)' : 'rgba(239, 68, 68, 0.08)'};" />
      </div>

      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <label style="font-size: 0.78rem; color: rgba(255,255,255,0.7);">เนื้อหาโพสต์ / Caption</label>
          <span class="char-counter" style="font-size: 0.72rem; color: rgba(255,255,255,0.4);">${(item.caption || '').length} ตัวอักษร</span>
        </div>
        <textarea class="facebook-caption-input" data-index="${index}" rows="3" placeholder="ระบุข้อความ Caption สำหรับโพสต์นี้..." style="font-size: 0.85rem; padding: 8px 10px; margin-bottom: 0; width: 100%; border-radius: 8px; line-height: 1.4;">${item.caption || ''}</textarea>
      </div>
    `;

    container.appendChild(card);
  });

  // Attach interactive listeners
  container.querySelectorAll('.facebook-video-input').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (facebookPostQueue[idx]) {
        facebookPostQueue[idx].video_path = e.target.value;
        facebookPostQueue[idx].has_video = !!e.target.value.trim();
      }
    });
  });

  container.querySelectorAll('.facebook-datetime-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (facebookPostQueue[idx]) {
        facebookPostQueue[idx].scheduled_datetime = e.target.value;
      }
    });
  });

  container.querySelectorAll('.facebook-caption-input').forEach(textarea => {
    textarea.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (facebookPostQueue[idx]) {
        facebookPostQueue[idx].caption = e.target.value;
        facebookPostQueue[idx].has_caption = !!e.target.value.trim();
        const card = e.target.closest('.facebook-post-card');
        const counter = card ? card.querySelector('.char-counter') : null;
        if (counter) counter.textContent = `${e.target.value.length} ตัวอักษร`;
      }
    });
  });

  container.querySelectorAll('.facebook-affiliate-input').forEach(input => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      if (facebookPostQueue[idx]) {
        const val = e.target.value.trim();
        facebookPostQueue[idx].affiliate_url = val;
        facebookPostQueue[idx].has_affiliate_url = !!val;
      }
    });
    input.addEventListener('change', () => {
      renderFacebookPostQueue();
    });
  });
}

async function runFacebookAutoPost(btnElement) {
  const presetSelect = document.getElementById('facebookPresetSelect');
  const presetVal = presetSelect ? presetSelect.value.trim() : '';
  const mainFolder = document.getElementById('cfg_facebook_main_folder')?.value.trim() || '';

  if (!presetVal && !mainFolder) {
    writeConsoleLine(`[Facebook Auto Post Error] ❌ กรุณาเลือก Preset หรือระบุโฟลเดอร์หลักก่อนเริ่มรัน Auto Post`, 'error', 'facebookConsole');
    alert('กรุณาเลือก Preset หรือระบุโฟลเดอร์หลักก่อนเริ่มรัน Auto Post');
    if (presetSelect) presetSelect.focus();
    return;
  }

  // 1. Check if queue has selected posts. If empty, auto-scan main folder first!
  let selectedPosts = facebookPostQueue.filter(p => p.checked !== false);
  if (selectedPosts.length === 0 && mainFolder) {
    writeConsoleLine(`[Facebook Auto Post] 🔍 ไม่พบรายการในคิว กำลังสแกนโฟลเดอร์ "${mainFolder}" อัตโนมัติ...`, 'info', 'facebookConsole');
    await scanFacebookBatch();
    selectedPosts = facebookPostQueue.filter(p => p.checked !== false);
  }

  // 2. If still empty, build direct post from main folder (like debug mode)
  if (selectedPosts.length === 0 && mainFolder) {
    const startDate = document.getElementById('cfg_facebook_start_date')?.value || '';
    const startHour = String(document.getElementById('cfg_facebook_start_hour')?.value || '18').padStart(2, '0');
    let schedDt = startDate ? `${startDate}T${startHour}:00:00` : '';
    selectedPosts = [{
      subfolder_name: 'Main Folder Post',
      subfolder_path: mainFolder,
      video_path: '',
      caption: '',
      affiliate_url: '',
      scheduled_datetime: schedDt,
      checked: true
    }];
  }

  if (selectedPosts.length === 0) {
    writeConsoleLine(`[Facebook Auto Post Error] ❌ ไม่มีรายการโพสต์ให้ดำเนินการ กรุณาระบุโฟลเดอร์หลักหรือกดสแกนคิวก่อน`, 'error', 'facebookConsole');
    alert('ไม่มีรายการโพสต์ให้ดำเนินการ กรุณาระบุโฟลเดอร์หลักหรือกดสแกนคิวก่อน');
    return;
  }

  // 3. Strict Check: Every selected post MUST have an Affiliate Link!
  const missingAffiliate = selectedPosts.filter(x => !x.affiliate_url || !x.affiliate_url.trim());
  if (missingAffiliate.length > 0) {
    const folderList = missingAffiliate.map(x => '• ' + (x.subfolder_name || 'Item')).slice(0, 8).join('\n');
    const msg = `❌ ไม่สามารถเริ่มรัน Auto Post ได้!\n\nตรวจพบ ${missingAffiliate.length} รายการที่ไม่มีไฟล์ Affiliate Link.md:\n\n${folderList}\n\n⛔ ระบบกำหนดว่าจะต้องมีไฟล์ Affiliate Link.md ครบทุกรายการจึงจะโพสต์ได้ กรุณาเพิ่มไฟล์หรือกรอกลิงก์ให้ครบถ้วนก่อน`;
    writeConsoleLine(`[Facebook Auto Post Error] ❌ ไม่สามารถเริ่มรันได้: มี ${missingAffiliate.length} รายการที่ไม่มีไฟล์ Affiliate Link.md`, 'error', 'facebookConsole');
    alert(msg);
    if (btnElement) {
      btnElement.disabled = false;
      btnElement.classList.remove('loading');
      const textSpan = btnElement.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🚀 เริ่มรัน Auto Post ตามคิว';
    }
    return;
  }

  const missingVideos = selectedPosts.filter(x => !x.video_path && !x.subfolder_path);
  if (missingVideos.length > 0) {
    if (!confirm(`มี ${missingVideos.length} รายการที่ยังไม่มีไฟล์วิดีโอ ต้องการดำเนินการต่อหรือไม่?`)) {
      return;
    }
  }

  const targetUrl = document.getElementById('cfg_facebook_page_url')?.value.trim() || '';
  if (targetUrl && !targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    writeConsoleLine(`[Facebook Auto Post Error] ❌ URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https:// (ค่าปัจจุบัน: ${targetUrl})`, 'error', 'facebookConsole');
    alert('URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย http:// หรือ https://');
    return;
  }
  if (!targetUrl) {
    writeConsoleLine(`[Facebook Auto Post] ℹ️ ไม่ได้ระบุ URL ของเพจ ระบบจะใช้หน้า Facebook ปัจจุบันที่เปิดอยู่บน Chrome 9222 อัตโนมัติ`, 'info', 'facebookConsole');
  }

  if (btnElement) {
    btnElement.disabled = true;
    btnElement.classList.add('loading');
    const textSpan = btnElement.querySelector('.btn-text');
    if (textSpan) textSpan.textContent = 'กำลังดำเนินการ Auto Post...';
  }

  const progressContainer = document.getElementById('facebookProgressContainer');
  const progressBar = document.getElementById('facebookProgressBar');
  const progressText = document.getElementById('facebookProgressText');

  if (progressContainer) progressContainer.classList.remove('hidden');
  if (progressBar) progressBar.style.width = '0%';
  if (progressText) progressText.textContent = `0% (0/${selectedPosts.length})`;

  const delayMin = parseFloat(document.getElementById('cfg_facebook_delay_min')?.value) || 5;
  const delayMax = parseFloat(document.getElementById('cfg_facebook_delay_max')?.value) || 15;

  writeConsoleLine(`🚀 เริ่มส่งคำสั่งรัน Facebook Auto Post สำหรับ ${selectedPosts.length} รายการที่เลือก (URL: ${targetUrl}, Delay: ${delayMin}s-${delayMax}s)...`, 'system', 'facebookConsole');

  try {
    const res = await jsonFetch('/api/facebook-autopost/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        posts: selectedPosts,
        target_url: targetUrl,
        delay_min: delayMin,
        delay_max: delayMax
      })
    });

    if (res.ok) {
      writeConsoleLine(`[Facebook Auto Post] ${res.message || 'เริ่มการทำงาน Auto Post เรียบร้อยแล้ว'}`, 'success', 'facebookConsole');
      
      let isDone = false;
      let lastMsg = '';
      while (!isDone) {
        await new Promise(r => setTimeout(r, 1200));
        try {
          const prog = await jsonFetch('/api/facebook-autopost/progress');
          if (prog) {
            if (progressBar) progressBar.style.width = `${prog.percent || 0}%`;
            if (progressText) progressText.textContent = `${prog.percent || 0}% (${prog.current || 0}/${prog.total || selectedPosts.length})`;
            if (prog.message && prog.message !== lastMsg) {
              writeConsoleLine(`[Facebook Auto Post] ${prog.message}`, prog.status === 'error' ? 'error' : 'info', 'facebookConsole');
              lastMsg = prog.message;
            }
            if (prog.status === 'completed' || prog.status === 'error' || prog.status === 'completed_with_errors') {
              isDone = true;
              if (prog.status === 'completed') {
                writeConsoleLine(`🎉 Auto Post ดำเนินการเสร็จสมบูรณ์ทุกรายการ!`, 'success', 'facebookConsole');
              } else if (prog.status === 'completed_with_errors') {
                writeConsoleLine(`⚠️ Auto Post สิ้นสุด: ${prog.message}`, 'warning', 'facebookConsole');
                if (prog.errors && prog.errors.length > 0) {
                  prog.errors.forEach(err => writeConsoleLine(`- ${err}`, 'error', 'facebookConsole'));
                }
              } else if (prog.status === 'error') {
                writeConsoleLine(`❌ Auto Post เกิดข้อผิดพลาด: ${prog.message}`, 'error', 'facebookConsole');
              }
            }
          }
        } catch (pollErr) {
          console.warn('Poll progress error:', pollErr);
        }
      }
    } else {
      writeConsoleLine(`[Facebook Auto Post Error] ${res.detail || res.message}`, 'error', 'facebookConsole');
    }
  } catch (e) {
    writeConsoleLine(`[Facebook Auto Post Error] ${e.message}`, 'error', 'facebookConsole');
  } finally {
    if (btnElement) {
      btnElement.disabled = false;
      btnElement.classList.remove('loading');
      const textSpan = btnElement.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🚀 เริ่มรัน Auto Post ตามคิว';
    }
  }
}

let isFacebookAutoPostStopping = false;

async function stopFacebookAutoPost(btnElement) {
  if (isFacebookAutoPostStopping) return;
  isFacebookAutoPostStopping = true;
  writeConsoleLine(`[Facebook Auto Post] 🛑 กำลังส่งคำสั่ง Force Stop เพื่อหยุดทุกกระบวนการ...`, 'warning', 'facebookConsole');
  if (btnElement) btnElement.disabled = true;

  try {
    const res = await jsonFetch('/api/facebook-autopost/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    writeConsoleLine(`[Facebook Auto Post] 🛑 ${res.message || 'สั่ง Force Stop สำเร็จ'}`, 'error', 'facebookConsole');
  } catch (err) {
    writeConsoleLine(`[Facebook Auto Post] 🛑 Force Stop Call: ${err.message}`, 'error', 'facebookConsole');
  } finally {
    const runBtn = document.getElementById('runFacebookAutoPostBtn');
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.classList.remove('loading');
      const textSpan = runBtn.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = '🚀 เริ่มรัน Auto Post ตามคิว';
    }
    if (btnElement) btnElement.disabled = false;
    isFacebookAutoPostStopping = false;
  }
}

function initFacebookAutoPostListeners() {
  const openUrlBtn = document.getElementById('btnOpenFacebookPageUrl');
  if (openUrlBtn) openUrlBtn.addEventListener('click', openFacebookPageUrl);

  const browseMainBtn = document.getElementById('browseFacebookMainFolderBtn');
  if (browseMainBtn) {
    browseMainBtn.addEventListener('click', async () => {
      try {
        const res = await jsonFetch('/api/utils/browse-directory');
        if (res.ok && res.path) {
          const input = document.getElementById('cfg_facebook_main_folder');
          if (input) input.value = res.path;
          updateTooltips();
        }
      } catch (err) {
        console.error('Browse facebook main folder error:', err);
      }
    });
  }

  const savePresetBtn = document.getElementById('saveFacebookPresetBtn');
  if (savePresetBtn) savePresetBtn.addEventListener('click', saveFacebookPreset);

  const deletePresetBtn = document.getElementById('deleteFacebookPresetBtn');
  if (deletePresetBtn) deletePresetBtn.addEventListener('click', deleteFacebookPreset);

  const presetSelect = document.getElementById('facebookPresetSelect');
  if (presetSelect) presetSelect.addEventListener('change', applyFacebookPreset);

  const folderModeSelect = document.getElementById('cfg_facebook_folder_mode');
  if (folderModeSelect) {
    folderModeSelect.addEventListener('change', updateFacebookFolderModeUI);
    updateFacebookFolderModeUI();
  }

  const scanBtn = document.getElementById('btnScanFacebookBatch');
  if (scanBtn) scanBtn.addEventListener('click', scanFacebookBatch);

  const toggleAllBtn = document.getElementById('toggleAllFacebookPostsBtn');
  if (toggleAllBtn) {
    toggleAllBtn.addEventListener('click', () => {
      const allChecked = facebookPostQueue.length > 0 && facebookPostQueue.every(p => p.checked !== false);
      facebookPostQueue.forEach(p => p.checked = !allChecked);
      renderFacebookPostQueue();
    });
  }

  const runBtn = document.getElementById('runFacebookAutoPostBtn');
  if (runBtn) runBtn.addEventListener('click', (e) => runFacebookAutoPost(e.currentTarget));

  const forceStopBtn = document.getElementById('btnFacebookForceStop');
  if (forceStopBtn) forceStopBtn.addEventListener('click', (e) => stopFacebookAutoPost(e.currentTarget));

  const clearConsoleBtn = document.getElementById('clearFacebookConsoleBtn');
  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      const consoleBox = document.getElementById('facebookConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }
}

// --- Shopee Affiliate Logic ---
let shopeeQueue = [];

function loadShopeePresets() {
  // Preset system removed
}
window.loadShopeePresets = loadShopeePresets;

function logShopeeConsole(msg, type = 'normal') {
  const consoleBox = document.getElementById('shopeeConsole');
  if (!consoleBox) return;
  const line = document.createElement('div');
  line.className = `console-line ${type}`;
  const timeStr = new Date().toLocaleTimeString('th-TH', { hour12: false });
  line.textContent = `[${timeStr}] ${msg}`;
  consoleBox.appendChild(line);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}


let isShopeeBrowsing = false;
async function browseShopeeMainFolder() {
  if (isShopeeBrowsing) return;
  isShopeeBrowsing = true;
  const btn = document.getElementById('browseShopeeMainFolderBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/utils/browse-directory');
    if (res && res.path) {
      document.getElementById('cfg_shopee_main_folder').value = res.path;
      logShopeeConsole(`📁 เลือกโฟลเดอร์หลัก: ${res.path}`, 'system');
    }
  } catch (e) {
    console.error('Directory browse failed:', e);
    logShopeeConsole(`❌ เลือกโฟลเดอร์ไม่สำเร็จ: ${e.message}`, 'error');
  } finally {
    isShopeeBrowsing = false;
    if (btn) btn.disabled = false;
  }
}

async function scanShopeeBatch() {
  const mainFolder = document.getElementById('cfg_shopee_main_folder')?.value || '';
  const subfolders = document.getElementById('cfg_shopee_subfolders')?.value || '';
  if (subfolders !== undefined) {
    localStorage.setItem('shopee_subfolders', subfolders);
  }
  const videoPrefix = document.getElementById('cfg_shopee_video_prefix')?.value || 'combined';
  const startDate = document.getElementById('cfg_shopee_start_date')?.value || '';
  const startHour = parseInt(document.getElementById('cfg_shopee_start_hour')?.value, 10) || 18;

  if (!mainFolder.trim()) {
    alert('กรุณาระบุโฟลเดอร์หลักสำหรับดึงข้อมูล (Main Target Folder)');
    return;
  }

  // 0. Auto-start ShopeeSave Watcher if not running
  try {
    const watcherStatus = await jsonFetch('/api/shopeesave-watcher/status');
    if (watcherStatus && !watcherStatus.running) {
      logShopeeConsole('📦 ตรวจพบ Watcher ยังไม่ทำงาน -> กำลังเปิด ShopeeSave Watcher อัตโนมัติ...', 'system');
      const startRes = await jsonFetch('/api/shopeesave-watcher/start', {
        method: 'POST',
        body: JSON.stringify({ project_dir: mainFolder.trim() })
      });
      if (startRes && startRes.ok) {
        logShopeeConsole(`🚀 [Auto-Start] ${startRes.message}`, 'success');
        showToast('เปิด ShopeeSave Watcher อัตโนมัติเรียบร้อย', 'success');
      }
      if (typeof fetchShopeeWatcherStatus === 'function') {
        fetchShopeeWatcherStatus();
      }
    }
  } catch (err) {
    console.warn('Auto-start watcher check failed:', err);
  }

  logShopeeConsole(`🔍 กำลังสแกนโฟลเดอร์: ${mainFolder}...`, 'system');

  try {
    const res = await jsonFetch('/api/shopee-affiliate/scan', {
      method: 'POST',
      body: JSON.stringify({
        main_folder: mainFolder,
        subfolders_str: subfolders,
        video_prefix: videoPrefix,
        start_date: startDate,
        start_hour: startHour
      })
    });

    if (!res.ok) {
      logShopeeConsole(`❌ สแกนล้มเหลว: ${res.detail || res.message}`, 'error');
      alert('สแกนล้มเหลว: ' + (res.detail || res.message));
      return;
    }

    shopeeQueue = (res.items || []).map(it => ({ ...it, checked: true }));
    renderShopeeQueue();
    updateShopeeCountBadge();
    logShopeeConsole(`✅ ${res.message} (พบทั้งหมด ${shopeeQueue.length} รายการ)`, 'success');

  } catch (e) {
    logShopeeConsole(`❌ สแกนล้มเหลว: ${e.message}`, 'error');
    alert('เกิดข้อผิดพลาดในการสแกน: ' + e.message);
  }
}

function clearShopeeBatch() {
  shopeeQueue = [];
  renderShopeeQueue();
  updateShopeeCountBadge();
  logShopeeConsole('🗑️ ล้างรายการคิว Shopee Affiliate เรียบร้อยแล้ว', 'system');
}

function updateShopeeCountBadge() {
  const badge = document.getElementById('shopeeBatchCountBadge');
  if (badge) {
    const activeCount = shopeeQueue.filter(p => p.checked !== false).length;
    badge.textContent = `${activeCount} Items Ready`;
  }
}

function renderShopeeQueue() {
  const list = document.getElementById('shopeeQueueList');
  if (!list) return;

  if (!shopeeQueue || shopeeQueue.length === 0) {
    list.innerHTML = `
      <div id="shopeeEmptyPlaceholder" style="text-align: center; padding: 40px 20px; color: rgba(255,255,255,0.4); font-size: 0.9rem; border: 1px dashed rgba(255,255,255,0.1); border-radius: 12px;">
        ยังไม่มีข้อมูล — กรุณาเลือกโฟลเดอร์แล้วกด <strong>"🔍 สแกนและจับคู่ข้อมูล"</strong>
      </div>
    `;
    return;
  }

  list.innerHTML = '';
  shopeeQueue.forEach((item, idx) => {
    const row = document.createElement('div');
    row.style.cssText = 'background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;';

    const topRow = document.createElement('div');
    topRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;';

    const left = document.createElement('div');
    left.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-grow: 1;';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = item.checked !== false;
    chk.style.cssText = 'cursor: pointer; width: 16px; height: 16px; margin: 0;';
    chk.addEventListener('change', () => {
      item.checked = chk.checked;
      updateShopeeCountBadge();
    });

    const title = document.createElement('span');
    title.style.cssText = 'font-weight: bold; color: #ff7e67; font-size: 0.95rem;';
    const numDisplay = item.number ? `#${item.number}` : `#${idx + 1}`;
    title.textContent = `${numDisplay} 🎯 คีย์เวิร์ด: ${item.keyword || item.subfolder_name}`;

    left.appendChild(chk);
    left.appendChild(title);

    topRow.appendChild(left);

    row.appendChild(topRow);
    list.appendChild(row);
  });
}

let shopeePollingInterval = null;

async function runShopeeAffiliate(btn) {
  const selectedItems = shopeeQueue.filter(p => p.checked !== false);
  if (selectedItems.length === 0) {
    alert('กรุณาเลือกรายการที่ต้องการรันอย่างน้อย 1 รายการ');
    return;
  }

  const delayMin = parseFloat(document.getElementById('cfg_shopee_delay_min')?.value) || 5;
  const delayMax = parseFloat(document.getElementById('cfg_shopee_delay_max')?.value) || 15;

  logShopeeConsole(`🚀 ส่งคำขอเริ่มรัน Shopee Affiliate ${selectedItems.length} รายการ...`, 'system');
  if (btn) btn.disabled = true;

  const progContainer = document.getElementById('shopeeProgressContainer');
  const progText = document.getElementById('shopeeProgressText');
  const progBar = document.getElementById('shopeeProgressBar');

  if (progContainer) progContainer.classList.remove('hidden');
  if (progText) progText.textContent = `0% (0/${selectedItems.length})`;
  if (progBar) progBar.style.width = '0%';

  try {
    const res = await jsonFetch('/api/shopee-affiliate/run', {
      method: 'POST',
      body: JSON.stringify({
        items: selectedItems,
        delay_min: delayMin,
        delay_max: delayMax
      })
    });

    if (!res.ok) {
      logShopeeConsole(`❌ เริ่มรันล้มเหลว: ${res.detail || res.message}`, 'error');
      alert('เริ่มรันล้มเหลว: ' + (res.detail || res.message));
      if (btn) btn.disabled = false;
      return;
    }

    logShopeeConsole(`✅ ${res.message}`, 'success');

    pollShopeeProgress(btn, selectedItems.length);
  } catch (e) {
    logShopeeConsole(`❌ เกิดข้อผิดพลาด: ${e.message}`, 'error');
    if (btn) btn.disabled = false;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showShopeeSkippedReviewModal(skipped, btn) {
  if (!skipped || skipped.length === 0) return;

  const rowsHtml = skipped.map((it, idx) => {
    const folderName = it.folder || `Item #${idx + 1}`;
    const origKw = it.keyword || '-';
    const suggestedKw = it.suggested_keyword || origKw;
    return `
      <div style="text-align: left; padding: 12px 14px; margin-bottom: 10px; background: rgba(255,255,255,0.05); border-radius: 10px; border: 1px solid rgba(255,255,255,0.1); border-left: 4px solid #f59e0b;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <span style="font-weight: 600; color: #ffb86c; font-size: 0.95rem;">📁 ${escapeHtml(folderName)}</span>
          <span style="font-size: 0.75rem; color: #ef4444; background: rgba(239,68,68,0.15); padding: 2px 8px; border-radius: 6px; font-weight: 600;">ไม่พบข้อมูล</span>
        </div>
        <div style="font-size: 0.82rem; color: rgba(255,255,255,0.6); margin-bottom: 8px;">
          คำค้นเดิม: <span style="text-decoration: line-through; color: #f87171;">"${escapeHtml(origKw)}"</span>
        </div>
        <div>
          <label style="display: block; font-size: 0.8rem; color: #38bdf8; font-weight: 600; margin-bottom: 4px;">
            💡 ชื่อสั้นที่แนะนำ (แก้ไขได้):
          </label>
          <input type="text"
            class="swal-retry-keyword-input"
            data-idx="${idx}"
            value="${escapeHtml(suggestedKw)}"
            style="width: 100%; padding: 8px 12px; background: rgba(0,0,0,0.5); border: 1px solid rgba(56, 189, 248, 0.6); border-radius: 8px; color: #fff; font-size: 0.92rem; outline: none; box-sizing: border-box;"
            placeholder="ระบุคำค้นหาสินค้าสั้นๆ..."
          />
        </div>
      </div>
    `;
  }).join('');

  if (typeof Swal !== 'undefined') {
    Swal.fire({
      icon: 'question',
      title: `พบสินค้าไม่ครบ (${skipped.length} รายการ)`,
      width: '660px',
      html: `
        <div style="color: rgba(255,255,255,0.85); font-size: 0.92rem; margin-bottom: 12px; text-align: left; line-height: 1.5;">
          ระบบขึ้นว่า <strong>"ไม่มีข้อมูล"</strong> สำหรับรายการด้านล่าง เนื่องจากคำค้นเดิมยาวหรือเจาะจงเกินไป<br>
          ระบบได้เสนอ <strong>ชื่อสินค้าที่สั้นลง</strong> ให้เรียบร้อย กรุณาตรวจสอบหรือแก้ไข แล้วกดยืนยันเพื่อ <strong>เปลี่ยนชื่อไฟล์ .md และรันใหม่อัตโนมัติ</strong>:
        </div>
        <div style="max-height: 360px; overflow-y: auto; padding-right: 6px; margin-bottom: 6px;">
          ${rowsHtml}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: `🔄 ยืนยันเปลี่ยนชื่อ & รันใหม่ (${skipped.length} รายการ)`,
      cancelButtonText: 'ข้ามรายการเหล่านี้ (Skip)',
      customClass: {
        popup: 'swal2-shopee-popup',
        confirmButton: 'swal2-shopee-confirm-btn',
        cancelButton: 'swal2-shopee-cancel-btn'
      },
      buttonsStyling: false,
      focusConfirm: false,
      preConfirm: () => {
        const inputs = document.querySelectorAll('.swal-retry-keyword-input');
        const itemsToRetry = [];
        inputs.forEach(inp => {
          const idx = parseInt(inp.getAttribute('data-idx'));
          const orig = skipped[idx];
          if (orig) {
            const newKw = inp.value.trim() || orig.suggested_keyword || orig.keyword;
            itemsToRetry.push({
              folder_path: orig.folder_path || '',
              file_path: orig.file_path || '',
              file_name: orig.file_name || '',
              number: orig.number || '',
              old_keyword: orig.keyword || '',
              new_keyword: newKw,
              item_raw: orig.item_raw || orig
            });
          }
        });
        return itemsToRetry;
      }
    }).then(async (result) => {
      if (result.isConfirmed && result.value && result.value.length > 0) {
        await executeShopeeRetryShortened(result.value, btn);
      }
    });
  } else {
    alert(`⚠️ ไม่พบข้อมูลสินค้าใน Shopee สำหรับ ${skipped.length} รายการ`);
  }
}

async function executeShopeeRetryShortened(itemsToRetry, btn) {
  const progContainer = document.getElementById('shopeeProgressContainer');
  const progText = document.getElementById('shopeeProgressText');
  const progBar = document.getElementById('shopeeProgressBar');

  if (progContainer) progContainer.classList.remove('hidden');
  if (progText) progText.textContent = `0% (0/${itemsToRetry.length})`;
  if (progBar) progBar.style.width = '0%';

  const delayMin = parseFloat(document.getElementById('cfg_shopee_delay_min')?.value) || 15;
  const delayMax = parseFloat(document.getElementById('cfg_shopee_delay_max')?.value) || 30;
  const targetUrl = document.getElementById('cfg_shopee_target_url')?.value || 'https://affiliate.shopee.co.th';

  logShopeeConsole(`🔄 กำลังบันทึกเปลี่ยนชื่อไฟล์ .md และเริ่มรันซ้ำ ${itemsToRetry.length} รายการ...`, 'info');
  if (btn) btn.disabled = true;

  try {
    const res = await jsonFetch('/api/shopee-affiliate/retry-shortened', {
      method: 'POST',
      body: JSON.stringify({
        items: itemsToRetry,
        delay_min: delayMin,
        delay_max: delayMax,
        target_url: targetUrl
      })
    });

    if (!res.ok) {
      logShopeeConsole(`❌ เริ่มรันซ้ำล้มเหลว: ${res.detail || res.message}`, 'error');
      alert('เริ่มรันซ้ำล้มเหลว: ' + (res.detail || res.message));
      if (btn) btn.disabled = false;
      return;
    }

    logShopeeConsole(`✅ ${res.message}`, 'success');
    showToast(`🚀 ${res.message}`, 'success');

    pollShopeeProgress(btn, itemsToRetry.length);
  } catch (err) {
    logShopeeConsole(`❌ เกิดข้อผิดพลาดในการรันซ้ำ: ${err.message}`, 'error');
    if (btn) btn.disabled = false;
  }
}

function pollShopeeProgress(btn, defaultTotal = 0) {
  const progText = document.getElementById('shopeeProgressText');
  const progBar = document.getElementById('shopeeProgressBar');

  if (shopeePollingInterval) clearInterval(shopeePollingInterval);
  shopeePollingInterval = setInterval(async () => {
    try {
      const prog = await jsonFetch('/api/shopee-affiliate/progress');
      const totalCount = prog.total || defaultTotal || 1;
      if (progText) progText.textContent = `${prog.percent || 0}% (${prog.current || 0}/${totalCount})`;
      if (progBar) progBar.style.width = `${prog.percent || 0}%`;

      if (prog.message) {
        logShopeeConsole(prog.message, prog.status === 'error' ? 'error' : 'normal');
      }

      if (prog.status === 'captcha_blocked') {
        clearInterval(shopeePollingInterval);
        shopeePollingInterval = null;
        if (btn) btn.disabled = false;
        logShopeeConsole(`🛑 ตรวจพบระบบกันบอท Shopee (CAPTCHA / Verification): ${prog.captcha_url || ''}`, 'error');
        showToast('⚠️ ตรวจพบระบบกันบอท Shopee (CAPTCHA)', 'error');

        const folderMsg = prog.blocked_folder ? `
          <div style="margin-bottom: 12px; padding: 8px 12px; background: rgba(255,255,255,0.06); border-radius: 8px; border-left: 3px solid #f59e0b;">
            <span style="color: #ffb86c; font-weight: 600;">📁 โฟลเดอร์ที่ติดปัญหา:</span>
            <span style="color: #fff; font-weight: 500; margin-left: 6px;">${escapeHtml(prog.blocked_folder)}</span>
          </div>
        ` : '';

        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'warning',
            title: '⚠️ ตรวจพบระบบกันบอท Shopee (CAPTCHA)',
            html: `
              <div style="text-align: left; font-size: 0.92rem; line-height: 1.6; color: rgba(255,255,255,0.9);">
                <p style="margin-bottom: 12px; color: #ff7e67; font-weight: 600;">
                  🛑 ระบบได้หยุดการทำงานทันที เนื่องจาก Shopee ตรวจพบการร้องขออัตโนมัติ และแสดงหน้ายืนยันความปลอดภัย (Anti-bot / CAPTCHA Verification)
                </p>
                ${folderMsg}
                <div style="background: rgba(238, 77, 45, 0.12); border-left: 4px solid #ee4d2d; padding: 12px 14px; border-radius: 8px; margin-bottom: 14px;">
                  <strong style="color: #ffb86c; font-size: 0.95rem;">📌 คำแนะนำสำหรับผู้ใช้งาน:</strong>
                  <ol style="margin: 8px 0 0 18px; padding: 0;">
                    <li style="margin-bottom: 4px;">สลับไปที่หน้าต่างเบราว์เซอร์ <strong>Chrome (Port 9222)</strong></li>
                    <li style="margin-bottom: 4px;">ทำการ <strong>เลื่อนจิ๊กซอว์ / แก้ไข CAPTCHA</strong> หรือยืนยันตัวตนบนหน้า Shopee ให้เสร็จสิ้น</li>
                    <li style="margin-bottom: 4px;">รอให้หน้าเว็บโหลดกลับเข้าสู่หน้าสินค้าปกติหรือหน้า Shopee Affiliate</li>
                    <li>เมื่อผ่านแล้ว ให้กลับมากด <strong>"🚀 เริ่มรัน Shopee Affiliate"</strong> เพื่อทำงานต่อทันที</li>
                  </ol>
                </div>
                <p style="font-size: 0.82rem; color: rgba(255,255,255,0.6); margin: 0;">
                  💡 <em>คำแนะนำ: หากเจอบ่อย แนะนำให้ปรับเพิ่มช่วง Delay (เช่น ขั้นต่ำ 10 - 20 วินาที) เพื่อลดความถี่ในการเรียกดูสินค้าครับ</em>
                </p>
              </div>
            `,
            confirmButtonText: 'รับทราบ (ไปปลดล็อค CAPTCHA ใน Chrome 9222)',
            customClass: {
              popup: 'swal2-shopee-popup',
              confirmButton: 'swal2-shopee-confirm-btn'
            },
            buttonsStyling: false
          });
        } else {
          alert(`⚠️ ตรวจพบระบบกันบอท Shopee (CAPTCHA)!\nกรุณาไปที่หน้าต่าง Chrome 9222 เพื่อเลื่อนแก้ CAPTCHA ด้วยตนเอง แล้วจึงกลับมากดรันใหม่`);
        }
        return;
      }

      if (prog.status === 'completed' || prog.status === 'completed_with_errors' || prog.status === 'error' || prog.status === 'stopped') {
        clearInterval(shopeePollingInterval);
        shopeePollingInterval = null;
        if (btn) btn.disabled = false;
        const isStop = prog.status === 'stopped';
        logShopeeConsole(`🏁 ${prog.message}`, isStop ? 'error' : (prog.status === 'completed' ? 'success' : 'error'));

        if (isStop) {
          showToast('🛑 บังคับหยุดการทำงาน Shopee Affiliate สำเร็จ', 'warning');
          return;
        }

        // Check if any items could not find products
        const skipped = prog.skipped_items || [];
        if (skipped.length > 0) {
          showShopeeSkippedReviewModal(skipped, btn);
        } else if (prog.status === 'completed') {
          // All items succeeded without any issues!
          const successCount = prog.success_count !== undefined ? prog.success_count : (prog.total || defaultTotal || 0);
          if (typeof Swal !== 'undefined') {
            Swal.fire({
              icon: 'success',
              title: 'ดำเนินการสำเร็จครบถ้วน 🎉',
              html: `
                <div style="font-size: 1rem; color: rgba(255,255,255,0.9); line-height: 1.6; margin-top: 8px;">
                  ระบบได้ค้นหาและดึงลิงก์ Affiliate สำเร็จเรียบร้อยแล้ว<br>
                  <strong style="color: #10b981; font-size: 1.28rem; display: inline-block; margin-top: 6px;">
                    ✅ ครบทั้งหมด ${successCount} รายการ
                  </strong>
                  <div style="font-size: 0.85rem; color: rgba(255,255,255,0.6); margin-top: 6px;">
                    (บันทึกลิงก์และจัดเก็บข้อมูลเรียบร้อย ไม่มีรายการใดติดปัญหา)
                  </div>
                </div>
              `,
              confirmButtonText: 'ตกลง',
              customClass: {
                popup: 'swal2-shopee-popup',
                confirmButton: 'swal2-shopee-confirm-btn'
              },
              buttonsStyling: false
            });
          } else {
            alert(`✅ ดำเนินการสำเร็จครบทั้งหมด ${successCount} รายการ!`);
          }
        }
      }
    } catch (err) {
      console.error('Shopee progress poll error:', err);
    }
  }, 1500);
}

async function stopShopeeAffiliate(btn) {
  logShopeeConsole('🛑 กำลังส่งสัญญาณ Force Stop ไปยัง Shopee Affiliate Engine...', 'error');
  if (btn) btn.disabled = true;

  // Immediate UI update
  const progText = document.getElementById('shopeeBatchProgressText');
  if (progText) progText.textContent = '🛑 หยุดการทำงานแล้ว (Stopped)';
  
  try {
    const res = await jsonFetch('/api/shopee-affiliate/stop', { method: 'POST' });
    logShopeeConsole(`🛑 ${res.message || 'สั่งหยุดการทำงานเรียบร้อยแล้ว'}`, 'error');
    showToast('🛑 ส่งคำสั่ง Force Stop เรียบร้อยแล้ว', 'warning');
    if (shopeePollingInterval) {
      clearInterval(shopeePollingInterval);
      shopeePollingInterval = null;
    }
  } catch (e) {
    logShopeeConsole(`❌ ไม่สามารถส่งคำสั่งหยุดได้: ${e.message}`, 'error');
    showToast(`❌ ส่งคำสั่งหยุดล้มเหลว: ${e.message}`, 'error');
  } finally {
    const runBtn = document.getElementById('runShopeeAffiliateBtn');
    if (runBtn) runBtn.disabled = false;
    if (btn) btn.disabled = false;
  }
}

async function getShopeeDebugTarget() {
  const customKw = document.getElementById('shopeeDebugKeyword')?.value?.trim();
  const selectedItem = shopeeQueue.find(p => p.checked !== false);
  return {
    keyword: customKw || (selectedItem ? (selectedItem.keyword || selectedItem.subfolder_name) : ''),
    item: selectedItem || null
  };
}

async function debugShopeeStep1(btn) {
  logShopeeConsole(`🌐 [Step 1] ตรวจสอบหน้าเว็บ Shopee บนเบราว์เซอร์...`, 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-1', {
      method: 'POST',
      body: JSON.stringify({})
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 1] ${res.message}`, 'success');
      showToast(res.message || 'Step 1: ตรวจพบหน้าเว็บ Shopee เรียบร้อย', 'success');
    } else {
      logShopeeConsole(`❌ [Step 1] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 1 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 1] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function debugShopeeStep2(btn) {
  const { keyword } = await getShopeeDebugTarget();
  if (!keyword) {
    showToast('กรุณาระบุคีย์เวิร์ด หรือสแกนและเลือกรายการในคิวก่อน', 'warning');
    logShopeeConsole('⚠️ [Step 2] ไม่พบคีย์เวิร์ดสำหรับค้นหา', 'warning');
    return;
  }
  logShopeeConsole(`🔍 [Step 2] กำลังพิมพ์ค้นหา: '${keyword}'...`, 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-2', {
      method: 'POST',
      body: JSON.stringify({ keyword })
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 2] ${res.message}`, 'success');
      showToast(`Step 2: ค้นหา '${keyword}' สำเร็จ`, 'success');
    } else {
      logShopeeConsole(`❌ [Step 2] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 2 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 2] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function debugShopeeStep3(btn) {
  logShopeeConsole('📈 [Step 3] กำลังคลิกจัดเรียงตาม "ขายดี"...', 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-3', {
      method: 'POST',
      body: JSON.stringify({})
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 3] ${res.message}`, 'success');
      showToast('Step 3: จัดเรียงขายดีสำเร็จ', 'success');
    } else {
      logShopeeConsole(`❌ [Step 3] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 3 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 3] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function debugShopeeStep4(btn) {
  logShopeeConsole('🎯 [Step 4] กำลังเลือกสินค้าค่าคอมสูงสุด & คลิกเข้าหน้ารายละเอียด...', 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-4', {
      method: 'POST',
      body: JSON.stringify({})
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 4] ${res.message}`, 'success');
      showToast('Step 4: เลือกสินค้าและเปิดหน้ารายละเอียดสำเร็จ', 'success');
    } else {
      logShopeeConsole(`❌ [Step 4] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 4 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 4] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function debugShopeeStep5(btn) {
  const { item } = await getShopeeDebugTarget();
  const folderPath = item?.folder_path || '';
  const filePath = item?.file_path || '';
  logShopeeConsole('🔗 [Step 5] กำลังกดปุ่ม "เอา ลิงก์" & บันทึกไฟล์ (ไม่กดดูสินค้า)...', 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-5', {
      method: 'POST',
      body: JSON.stringify({ folder_path: folderPath, file_path: filePath })
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 5] ${res.message}`, 'success');
      if (res.affiliate_link) logShopeeConsole(`🔗 Affiliate Link: ${res.affiliate_link}`, 'success');
      if (res.real_product_link || res.product_link) logShopeeConsole(`🛒 Real Product Link: ${res.real_product_link || res.product_link}`, 'info');
      showToast('Step 5: เอาลิงก์สำเร็จ (ไม่กดดูสินค้า)', 'success');
    } else {
      logShopeeConsole(`❌ [Step 5] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 5 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 5] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function debugShopeeStep6(btn) {
  const { item } = await getShopeeDebugTarget();
  const targetDir = item?.folder_path || '';
  logShopeeConsole('👁️ [Step 6] กำลังกดปุ่ม "ดูสินค้า" (Trusted Click)...', 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/debug/step-6', {
      method: 'POST',
      body: JSON.stringify({ target_dir: targetDir })
    });
    if (res.ok) {
      logShopeeConsole(`✅ [Step 6] ${res.message}`, 'success');
      if (res.real_product_link) logShopeeConsole(`🛒 Real Product Link: ${res.real_product_link}`, 'info');
      showToast('Step 6: เปิดแท็บสินค้าสำเร็จ', 'success');
    } else {
      logShopeeConsole(`❌ [Step 6] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'Step 6 ล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [Step 6] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runShopeeSingleItem(item, btn) {
  if (!item) return;
  const numDisplay = item.number ? `#${item.number}` : item.subfolder_name;
  logShopeeConsole(`🚀 [รันเดี่ยว] กำลังเริ่มรัน ${numDisplay} (${item.keyword || item.subfolder_name})...`, 'system');
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopee-affiliate/run', {
      method: 'POST',
      body: JSON.stringify({ items: [item], profile_port: 9222 })
    });
    if (res.ok) {
      logShopeeConsole(`✅ [รันเดี่ยว] ส่งคำขอรันสำเร็จ: ${res.message}`, 'success');
      showToast(`เริ่มรัน ${numDisplay} เรียบร้อย`, 'success');
      startShopeePolling();
    } else {
      logShopeeConsole(`❌ [รันเดี่ยว] ${res.detail || 'เกิดข้อผิดพลาด'}`, 'error');
      showToast(res.detail || 'รันเดี่ยวล้มเหลว', 'error');
    }
  } catch (e) {
    logShopeeConsole(`❌ [รันเดี่ยว] Exception: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ==============================================================================
// ShopeeSave Auto-Watcher Logic
// ==============================================================================
let shopeeWatcherPollingInterval = null;

async function fetchShopeeWatcherStatus() {
  try {
    const res = await jsonFetch('/api/shopeesave-watcher/status');
    if (!res || !res.ok) return;

    const badge = document.getElementById('shopeeWatcherStatusBadge');
    const startBtn = document.getElementById('btnStartShopeeWatcher');
    const stopBtn = document.getElementById('btnStopShopeeWatcher');

    if (badge) {
      if (res.running) {
        badge.textContent = `🟢 Running (PID: ${res.pid || 'Active'})`;
        badge.style.background = 'rgba(16, 185, 129, 0.2)';
        badge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
        badge.style.color = '#34d399';
      } else {
        badge.textContent = '⚪ Stopped';
        badge.style.background = 'rgba(255, 255, 255, 0.08)';
        badge.style.border = '1px solid rgba(255, 255, 255, 0.15)';
        badge.style.color = 'rgba(255, 255, 255, 0.6)';
      }
    }

    if (startBtn) startBtn.disabled = !!res.running;
    if (stopBtn) stopBtn.disabled = !res.running;

    if (res.last_logs && Array.isArray(res.last_logs)) {
      renderShopeeWatcherLogs(res.last_logs);
    }
  } catch (e) {
    // Ignore transient polling errors
  }
}

function renderShopeeWatcherLogs(logs) {
  const consoleBox = document.getElementById('shopeeWatcherConsole');
  if (!consoleBox || !logs || logs.length === 0) return;

  consoleBox.innerHTML = '';
  logs.forEach(msg => {
    const line = document.createElement('div');
    let cls = 'system';
    if (msg.includes('SUCCESS') || msg.includes('✅') || msg.includes('Started')) cls = 'success';
    else if (msg.includes('Error') || msg.includes('❌') || msg.includes('Failed')) cls = 'error';
    else if (msg.includes('WAIT') || msg.includes('⏳') || msg.includes('Renamed') || msg.includes('🛡️')) cls = 'warning';
    line.className = `console-line ${cls}`;
    line.textContent = msg;
    consoleBox.appendChild(line);
  });
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

async function startShopeeWatcher(btn) {
  if (btn) btn.disabled = true;
  const mainFolderInput = document.getElementById('cfg_shopee_main_folder');
  const projectDir = mainFolderInput ? mainFolderInput.value.trim() : '';

  try {
    const res = await jsonFetch('/api/shopeesave-watcher/start', {
      method: 'POST',
      body: JSON.stringify({ project_dir: projectDir })
    });
    if (res.ok) {
      showToast(res.message || 'ShopeeSave Watcher เริ่มทำงานแล้ว', 'success');
      logShopeeConsole(`🚀 [ShopeeSave Watcher] ${res.message}`, 'success');
    } else {
      showToast(res.detail || 'ไม่สามารถเปิด Watcher ได้', 'error');
      logShopeeConsole(`❌ [ShopeeSave Watcher] ${res.detail}`, 'error');
    }
    await fetchShopeeWatcherStatus();
  } catch (e) {
    showToast(`Error: ${e.message}`, 'error');
    logShopeeConsole(`❌ [ShopeeSave Watcher] Error: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function stopShopeeWatcher(btn) {
  if (btn) btn.disabled = true;
  try {
    const res = await jsonFetch('/api/shopeesave-watcher/stop', {
      method: 'POST'
    });
    if (res.ok) {
      showToast(res.message || 'ShopeeSave Watcher หยุดทำงานแล้ว', 'info');
      logShopeeConsole(`🛑 [ShopeeSave Watcher] ${res.message}`, 'info');
    } else {
      showToast(res.detail || 'ไม่สามารถหยุด Watcher ได้', 'error');
    }
    await fetchShopeeWatcherStatus();
  } catch (e) {
    showToast(`Error: ${e.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function refreshShopeeWatcherLogs() {
  try {
    const res = await jsonFetch('/api/shopeesave-watcher/logs?lines=60');
    if (res.ok && res.logs) {
      renderShopeeWatcherLogs(res.logs);
      showToast('อัปเดต Log สำเร็จ', 'success');
    }
  } catch (e) {
    showToast(`Error: ${e.message}`, 'error');
  }
}

async function clearShopeeWatcherLogs() {
  try {
    const res = await jsonFetch('/api/shopeesave-watcher/clear-logs', { method: 'POST' });
    if (res.ok) {
      const consoleBox = document.getElementById('shopeeWatcherConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Logs cleared.</div>';
      showToast('ล้าง Log เรียบร้อย', 'success');
    }
  } catch (e) {
    showToast(`Error: ${e.message}`, 'error');
  }
}

function initShopeeAffiliateListeners() {
  const browseBtn = document.getElementById('browseShopeeMainFolderBtn');
  if (browseBtn) browseBtn.addEventListener('click', browseShopeeMainFolder);

  const setDefaultBtn = document.getElementById('setShopeeMainFolderDefaultBtn');
  if (setDefaultBtn) {
    setDefaultBtn.addEventListener('click', async () => {
      const input = document.getElementById('cfg_shopee_main_folder');
      const val = input ? input.value.trim() : '';
      if (!val) {
        showToast('กรุณาระบุหรือเลือกโฟลเดอร์ก่อนตั้งเป็นค่าเริ่มต้น', 'warning');
        return;
      }
      localStorage.setItem('shopee_default_main_folder', val);
      try {
        await jsonFetch('/api/config/set-default', {
          method: 'POST',
          body: JSON.stringify({ key: 'shopee_main_folder', value: val })
        });
        showToast(`บันทึกโฟลเดอร์หลัก Shopee เป็นค่าเริ่มต้นแล้ว: ${val}`, 'success');
        logShopeeConsole(`📌 บันทึกค่าเริ่มต้นโฟลเดอร์หลัก: ${val}`, 'success');
      } catch (e) {
        showToast(`บันทึกค่าเริ่มต้นสำเร็จ: ${val}`, 'success');
        logShopeeConsole(`📌 บันทึกค่าเริ่มต้นโฟลเดอร์หลัก: ${val}`, 'success');
      }
    });
  }

  const setDelayDefaultBtn = document.getElementById('setShopeeDelayDefaultBtn');
  if (setDelayDefaultBtn) {
    setDelayDefaultBtn.addEventListener('click', async () => {
      const minInput = document.getElementById('cfg_shopee_delay_min');
      const maxInput = document.getElementById('cfg_shopee_delay_max');
      const minVal = minInput ? parseFloat(minInput.value) || 0 : 5;
      const maxVal = maxInput ? parseFloat(maxInput.value) || 0 : 15;
      if (minVal > maxVal) {
        showToast('ค่า Min ต้องไม่มากกว่า Max', 'warning');
        return;
      }
      localStorage.setItem('shopee_default_delay_min', minVal);
      localStorage.setItem('shopee_default_delay_max', maxVal);
      try {
        await jsonFetch('/api/config/set-defaults', {
          method: 'POST',
          body: JSON.stringify({
            updates: {
              shopee_delay_min: minVal,
              shopee_delay_max: maxVal
            }
          })
        });
        showToast(`บันทึกค่าเริ่มต้นการหน่วงเวลา Shopee: ${minVal} - ${maxVal} วิ สำเร็จ`, 'success');
        logShopeeConsole(`📌 บันทึกค่าเริ่มต้นการหน่วงเวลา: ${minVal} - ${maxVal} วิ`, 'success');
      } catch (err) {
        console.error('Failed to save default Shopee delay:', err);
        showToast(`บันทึกในเครื่องแล้ว (${minVal} - ${maxVal} วิ)`, 'success');
        logShopeeConsole(`📌 บันทึกค่าเริ่มต้นการหน่วงเวลา: ${minVal} - ${maxVal} วิ`, 'success');
      }
    });
  }

  const subfoldersInput = document.getElementById('cfg_shopee_subfolders');
  if (subfoldersInput) {
    const savedSub = localStorage.getItem('shopee_subfolders');
    if (savedSub !== null && savedSub !== undefined && !subfoldersInput.value) {
      subfoldersInput.value = savedSub;
    }
    subfoldersInput.addEventListener('input', () => {
      localStorage.setItem('shopee_subfolders', subfoldersInput.value);
    });
    subfoldersInput.addEventListener('change', () => {
      localStorage.setItem('shopee_subfolders', subfoldersInput.value);
    });
  }

  const scanBtn = document.getElementById('btnScanShopeeBatch');
  if (scanBtn) scanBtn.addEventListener('click', scanShopeeBatch);

  const clearBtn = document.getElementById('btnClearShopeeBatch');
  if (clearBtn) clearBtn.addEventListener('click', clearShopeeBatch);

  const toggleAllBtn = document.getElementById('toggleAllShopeeItemsBtn');
  if (toggleAllBtn) {
    toggleAllBtn.addEventListener('click', () => {
      const allChecked = shopeeQueue.length > 0 && shopeeQueue.every(p => p.checked !== false);
      shopeeQueue.forEach(p => p.checked = !allChecked);
      renderShopeeQueue();
      updateShopeeCountBadge();
    });
  }

  const runBtn = document.getElementById('runShopeeAffiliateBtn');
  if (runBtn) runBtn.addEventListener('click', (e) => runShopeeAffiliate(e.currentTarget));

  const forceStopBtn = document.getElementById('btnShopeeForceStop');
  if (forceStopBtn) forceStopBtn.addEventListener('click', (e) => stopShopeeAffiliate(e.currentTarget));

  // Step Debugger Listeners
  const autoFillBtn = document.getElementById('btnShopeeDebugAutoFill');
  if (autoFillBtn) {
    autoFillBtn.addEventListener('click', () => {
      const selected = shopeeQueue.find(p => p.checked !== false);
      const kwInput = document.getElementById('shopeeDebugKeyword');
      if (selected && kwInput) {
        kwInput.value = selected.keyword || selected.subfolder_name;
        showToast(`ดึงคีย์เวิร์ด #${selected.number || '1'}: ${kwInput.value}`, 'success');
      } else {
        showToast('ไม่พบรายการที่เลือกในคิว กรุณาสแกนหรือติ๊กเลือกก่อน', 'warning');
      }
    });
  }

  const step1Btn = document.getElementById('btnShopeeDebugStep1');
  if (step1Btn) step1Btn.addEventListener('click', (e) => debugShopeeStep1(e.currentTarget));

  const step2Btn = document.getElementById('btnShopeeDebugStep2');
  if (step2Btn) step2Btn.addEventListener('click', (e) => debugShopeeStep2(e.currentTarget));

  const step3Btn = document.getElementById('btnShopeeDebugStep3');
  if (step3Btn) step3Btn.addEventListener('click', (e) => debugShopeeStep3(e.currentTarget));

  const step4Btn = document.getElementById('btnShopeeDebugStep4');
  if (step4Btn) step4Btn.addEventListener('click', (e) => debugShopeeStep4(e.currentTarget));

  const step5Btn = document.getElementById('btnShopeeDebugStep5');
  if (step5Btn) step5Btn.addEventListener('click', (e) => debugShopeeStep5(e.currentTarget));

  const step6Btn = document.getElementById('btnShopeeDebugStep6');
  if (step6Btn) step6Btn.addEventListener('click', (e) => debugShopeeStep6(e.currentTarget));

  const clearConsoleBtn = document.getElementById('clearShopeeConsoleBtn');
  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      const consoleBox = document.getElementById('shopeeConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }

  // ShopeeSave Watcher listeners
  const startWatcherBtn = document.getElementById('btnStartShopeeWatcher');
  if (startWatcherBtn) startWatcherBtn.addEventListener('click', (e) => startShopeeWatcher(e.currentTarget));

  const stopWatcherBtn = document.getElementById('btnStopShopeeWatcher');
  if (stopWatcherBtn) stopWatcherBtn.addEventListener('click', (e) => stopShopeeWatcher(e.currentTarget));

  const refreshWatcherLogsBtn = document.getElementById('btnRefreshShopeeWatcherLogs');
  if (refreshWatcherLogsBtn) refreshWatcherLogsBtn.addEventListener('click', refreshShopeeWatcherLogs);

  const clearWatcherLogsBtn = document.getElementById('btnClearShopeeWatcherLogs');
  if (clearWatcherLogsBtn) clearWatcherLogsBtn.addEventListener('click', clearShopeeWatcherLogs);

  // Initial fetch status & start periodic polling
  fetchShopeeWatcherStatus();
  if (!shopeeWatcherPollingInterval) {
    shopeeWatcherPollingInterval = setInterval(() => {
      const view = document.getElementById('shopeeAffiliateView');
      if (view && !view.classList.contains('hidden')) {
        fetchShopeeWatcherStatus();
      }
    }, 3000);
  }
}

const staticTooltips = {
  // ShopeeSave Watcher
  "btnStartShopeeWatcher": "▶️ เปิดการทำงาน ShopeeSave Watcher:<br>- เฝ้าตรวจจับโฟลเดอร์ใน ~/Downloads/ShopeeSave_* อัตโนมัติ<br>- แก้ปัญหาชื่อไฟล์ชนกัน และย้ายเข้าโฟลเดอร์ตอน",
  "btnStopShopeeWatcher": "⏹️ ปิดการทำงาน ShopeeSave Watcher:<br>- สั่งหยุด Background Daemon ทันที",
  // Settings / Profile
  "openSettings": "⚙️ ตั้งค่าระบบ (Settings):<br>- แก้ไขพอร์ต, หน่วงเวลา, หรือ URL เริ่มต้น",
  "launchProfile": "🚀 เปิดเบราว์เซอร์ Chrome แบบโหมด Remote Debugging บนพอร์ตที่เลือก เพื่อให้บอทสามารถควบคุมได้",
  "closeBrowser": "❌ ปิดเบราว์เซอร์ Chrome ที่กำลังทำงานอยู่บนพอร์ตนี้ เพื่อเริ่มใหม่หรือยุติการทำงาน",
  "setProfile": "📌 ตั้งค่าโปรไฟล์ปัจจุบันเป็นโปรไฟล์เริ่มต้น (Default)",
  "editProfileBtn": "✏️ แก้ไขโปรไฟล์ (Edit Profile):<br>- แก้ไขชื่อโปรไฟล์, พอร์ต (Port), และ Path",
  "addProfileBtn": "➕ เพิ่มโปรไฟล์ (Add Profile):<br>- สร้างโปรไฟล์ Chrome ใหม่",
  "deleteProfileBtn": "🗑️ ลบโปรไฟล์ (Delete Profile):<br>- ลบโปรไฟล์ปัจจุบันออกจากระบบ",

  // Tabs
  "tabImageGenBtn": "🖼️ แถบสร้างภาพ (Image Generation):<br>- รันเจเนอเรตภาพจาก Gemini หรือ ChatGPT",
  "tabVideoGenBtn": "🎬 แถบสร้างวิดีโอ (Video Generation):<br>- รันเจเนอเรตวิดีโอบน Google Flow",
  "tabVideoHelperBtn": "🎥 แถบช่วยเหลือวิดีโอ (Video Helper):<br>- รวมคลิปวิดีโอเข้าด้วยกัน (Combine Mode)",
  "tabSeedanceGenBtn": "💃 แถบ Seedance Gen:<br>- สร้างคลิปเต้น (สำหรับอนาคต)",
  "tabFacebookAutoPostBtn": "📘 แถบ Facebook Auto Post:<br>- ดึงข้อมูลแบบ Batch และตั้งเวลาโพสต์คลิปลง Facebook",
  "tabMetaAutoPostBtn": "📢 แถบ Meta Auto Post (Facebook Automation):<br>- ดึงข้อมูลแบบ Batch และตั้งเวลาโพสต์คลิปลง Facebook/Meta",

  // Image Gen
  "browseLakornPathBtn": "📁 เลือกโฟลเดอร์ละคร (Browse...):<br>- เลือกโฟลเดอร์รูปภาพหรือบทละคร",
  "setLakornPathDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set default):<br>- จำ Path โฟลเดอร์ปัจจุบันไว้",
  "activeRoundsWrapper": "✅ เลือกรอบที่จะทำงาน (Active Rounds):<br>- ใส่ตัวเลขรอบที่ต้องการ เช่น 1-10 หรือระบุทีละรอบ เช่น 1,3,5 หรือผสม เช่น 1-5,7,9",
  "addRoundBtn": "➕ เพิ่มรอบพรอพต์ (Add Round):<br>- สร้างหน้าต่างพรอพต์รอบใหม่",
  "resetAllRoundsBtn": "🔄 ล้างข้อมูลทุกรอบ (Empty All Round):<br>- ลบพรอพต์ทั้งหมดในทุกรอบ",
  "resetAllRoundsBtn2": "🔄 ล้างข้อมูลทุกรอบ (Empty All Round):<br>- ลบพรอพต์ทั้งหมดในทุกรอบ",
  "addImagePromptBtn": "➕ เพิ่มพรอพต์ (Add Prompt):<br>- เพิ่มพรอพต์ใหม่ในรอบปัจจุบัน",
  "saveImagePromptsBtn": "💾 บันทึกพรอพต์ (Save Prompts):<br>- บันทึกพรอพต์และภาพลงไฟล์ Config",
  "deleteAllImagePromptsBtn": "🗑️ ลบพรอพต์ทั้งหมด (Delete All):<br>- ลบพรอพต์ทั้งหมดในรอบนี้",
  "browseRefImagesDirBtn": "📁 เลือกโฟลเดอร์ภาพอ้างอิง (Browse):<br>- เลือกโฟลเดอร์รูป Reference",
  "setRefImagesDirForAllBtn": "📌 ใช้โฟลเดอร์นี้กับทุกพรอพต์ (Set for all):<br>- ก๊อปปี้ Path โฟลเดอร์ให้พรอพต์อื่นๆ ด้วย",
  "setChatgptUrlDefaultBtn": "📌 ตั้ง URL เป็นค่าเริ่มต้น (Set Default)",
  "setChatgptChatModeDefaultBtn": "📌 ตั้งโหมดเป็นค่าเริ่มต้น (Set Default)",
  "setCheckSettingsDefaultBtn": "📌 ตั้งค่าหน่วงเวลา (Set Default)",
  "clearImageConsoleBtn": "🧹 ล้างหน้าต่าง Log (Clear)",

  // Video Gen
  "browseVideoLakornPathBtn": "📁 เลือกโฟลเดอร์บท (Browse...)",
  "setVideoLakornPathDefaultBtn": "📌 ตั้งโฟลเดอร์เริ่มต้น (Set default)",
  "setVideoLakornEpDefaultBtn": "📌 ตั้งค่า EP เริ่มต้น (Set default)",
  "videoActiveRoundsBtn": "✅ เลือกรอบวิดีโอ (Active Rounds)",
  "selectAllVideoRoundsBtn": "☑️ เลือกทุกรอบ (Select All)",
  "deselectAllVideoRoundsBtn": "🔲 ยกเลิกทุกรอบ (Deselect All)",
  "addVideoRoundBtn": "➕ เพิ่มรอบวิดีโอ (Add Round)",
  "resetAllVideoRoundsBtn": "🔄 ล้างข้อมูลทุกรอบวิดีโอ (Reset All)",
  "addVideoPromptBtn": "➕ เพิ่มพรอพต์วิดีโอ (Add Prompt)",
  "saveVideoPromptsBtn": "💾 บันทึกพรอพต์วิดีโอ (Save Prompts)",
  "deleteAllVideoPromptsBtn": "🗑️ ลบพรอพต์ทั้งหมด (Delete All)",
  "setVideoWaitSecondsDefaultBtn": "📌 ตั้งค่าดีเลย์ (Set Default)",
  "clearVideoConsoleBtn": "🧹 ล้างหน้าต่าง Log (Clear)",

  // Video Helper
  "setVideoPrefixDefaultBtn": "📌 ตั้งคำนำหน้า (Set Default):<br>- Prefix ที่จะใส่หน้านามสกุลไฟล์",
  "browseAudioBtn": "🎵 เลือกไฟล์เพลง (Browse):<br>- เลือกไฟล์เสียงจากในเครื่อง (รองรับ mp3, wav, aac ฯลฯ)",
  "setViewChannelAudioDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกเพลงนี้เป็นค่าตั้งต้น",
  "setViewChannelDurationsDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกความยาววิดีโอทั้ง 5 ช่องเป็นค่าตั้งต้น",
  "setViewChannelAudioBoostDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกค่าเร่งเสียงเพลงเป็นค่าตั้งต้น",
  "setViewChannelVideoAudioBoostDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกค่าลด/เพิ่มเสียงวิดีโอเป็นค่าตั้งต้น",
  "browseOutputBtn": "📁 เลือกโฟลเดอร์ผลลัพธ์ (Browse)",
  "setVideoOutputDefaultBtn": "📌 ตั้ง Path ผลลัพธ์เริ่มต้น (Set Default)",
  "addVideoCombineSetBtn": "➕ เพิ่มเซ็ตวิดีโอ (Add Set):<br>- สร้างช่วงการรวมโฟลเดอร์อัตโนมัติ",
  
  // Seedance
  "runSeedanceBatchBtn": "🚀 วาง Prompt / รัน Seedance:<br>- วาง Prompt, แนบ/ล้างรูปภาพ (รออัปโหลดอย่างน้อย 5 วินาที พร้อมตรวจเช็คปุ่มหมุน) และกดปุ่ม Generate บน Dreamina (ไม่เปลี่ยนแปลงโมเดล, สัดส่วน, หรือระยะเวลา)",
  "btnCheckSeedanceErrors": "🔍 ตรวจสอบ Error บน Dreamina:<br>- สแกนอ่านรายการที่สร้างไม่สำเร็จ เช่น วิดีโอติดเนื้อหาของบุคคลที่สาม และสรุปรายงานใน Modal",
  "addSeedancePromptBtn": "➕ เพิ่มพรอพต์ (Add Prompt)",
  "saveSeedancePromptsBtn": "💾 บันทึกพรอพต์ (Save)",
  "deleteAllSeedancePromptsBtn": "🗑️ ลบทั้งหมด (Delete All)",
  "clearSeedanceConsoleBtn": "🧹 ล้าง Log (Clear)",

  // Meta Auto Post
  "btnOpenMetaPageUrl": "🌐 ไปที่หน้าเพจนี้ (Open / Redirect):<br>- เปิด Chrome ไปยัง URL ของช่อง/เพจนี้ทันที",
  "browseMetaMainFolderBtn": "📁 เลือกโฟลเดอร์หลัก (Browse...):<br>- เลือกโฟลเดอร์ที่มีโฟลเดอร์ย่อยบรรจุวิดีโอและ Caption",
  "saveMetaPresetBtn": "💾 บันทึก Preset Meta Auto Post:<br>- บันทึกค่าการตั้งค่า, ลิงก์เพจ และชั่วโมงที่เริ่มโพสต์เก็บไว้",
  "deleteMetaPresetBtn": "🗑️ ลบ Preset ที่เลือก",
  "btnScanMetaBatch": "🔍 สแกนและจับคู่ข้อมูล (Scan & Auto-Pair):<br>- สแกนไฟล์วิดีโอ (combined*), แคปชั่น (caption.md), และจัดคิวโพสต์วันละ 1 โพสต์ตามชั่วโมงที่ระบุ (สุ่มนาที 00-59)",
  "btnClearMetaBatch": "🗑️ ล้างรายการโพสต์ที่จับคู่ไว้ทั้งหมดในตาราง",
  "runMetaAutoPostBtn": "🚀 รัน Auto Post ตามคิว:<br>- เริ่มส่งโพสต์ตามรายการที่เตรียมไว้ทั้งหมดไปยัง Facebook/Meta",
  "btnMetaForceStop": "🛑 บังคับหยุดทำงาน (Force Stop):<br>- หยุดกระบวนการโพสต์ที่กำลังทำงานอยู่ทันทีโดยไม่ปิดหน้าเบราว์เซอร์",
  "clearMetaConsoleBtn": "🧹 ล้างหน้าต่าง Log (Clear)",

  // Facebook Auto Post
  "btnOpenFacebookPageUrl": "🌐 ไปที่หน้าเพจนี้ (Open / Redirect):<br>- เปิด Chrome ไปยัง URL ของช่อง/เพจนี้ทันที",
  "browseFacebookMainFolderBtn": "📁 เลือกโฟลเดอร์หลัก (Browse...):<br>- เลือกโฟลเดอร์ที่มีโฟลเดอร์ย่อยบรรจุวิดีโอและ Caption",
  "saveFacebookPresetBtn": "💾 บันทึก Preset Facebook Auto Post:<br>- บันทึกค่าการตั้งค่า, ลิงก์เพจ และชั่วโมงที่เริ่มโพสต์เก็บไว้",
  "deleteFacebookPresetBtn": "🗑️ ลบ Preset ที่เลือก",
  "btnScanFacebookBatch": "🔍 สแกนและจับคู่ข้อมูล (Scan & Auto-Pair):<br>- สแกนไฟล์วิดีโอ (combined*), แคปชั่น (caption.md), และจัดคิวโพสต์วันละ 1 โพสต์ตามชั่วโมงที่ระบุ (สุ่มนาที 00-59)",
  "runFacebookAutoPostBtn": "🚀 รัน Auto Post ตามคิว:<br>- เริ่มส่งโพสต์ตามรายการที่เตรียมไว้ทั้งหมดไปยัง Facebook",
  "btnFacebookForceStop": "🛑 บังคับหยุดทำงาน (Force Stop):<br>- หยุดกระบวนการโพสต์ที่กำลังทำงานอยู่ทันทีโดยไม่ปิดหน้าเบราว์เซอร์",
  "clearFacebookConsoleBtn": "🧹 ล้างหน้าต่าง Log (Clear)",

  // Shopee Affiliate
  "tabShopeeAffiliateBtn": "🛍️ แถบ Shopee Affiliate:<br>- จัดการและอัปโหลดเนื้อหา/โพสต์ Shopee Affiliate อัตโนมัติ",
  "browseShopeeMainFolderBtn": "📁 เลือกโฟลเดอร์หลัก (Browse...):<br>- เลือกโฟลเดอร์ที่บรรจุสื่อและข้อมูลสินค้า",
  "setShopeeMainFolderDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกพาธโฟลเดอร์นี้เป็นค่าเริ่มต้นเมื่อเปิดโปรแกรม",
  "setShopeeDelayDefaultBtn": "📌 ตั้งเป็นค่าเริ่มต้น (Set Default):<br>- บันทึกช่วงหน่วงเวลาสุ่มนี้ (Min - Max) เป็นค่าเริ่มต้นเมื่อเปิดโปรแกรม",
  "btnScanShopeeBatch": "🔍 สแกนและเตรียมคิว (Scan Queue):<br>- สแกนหาไฟล์สื่อและข้อมูลเพื่อเตรียมรัน Shopee Affiliate",
  "btnClearShopeeBatch": "🗑️ ล้างรายการคิว Shopee ทั้งหมด",
  "runShopeeAffiliateBtn": "🚀 รัน Shopee Affiliate:<br>- เริ่มทำงานส่งข้อมูลตามคิวอัตโนมัติ",
  "btnShopeeForceStop": "🛑 บังคับหยุดทำงาน (Force Stop):<br>- หยุดกระบวนการ Shopee Affiliate ทันที",
  "clearShopeeConsoleBtn": "🧹 ล้างหน้าต่าง Log (Clear)"
};

function initAllTooltips() {
  let count = 0;
  for (const [id, text] of Object.entries(staticTooltips)) {
    const btn = document.getElementById(id);
    if (!btn) {
      console.warn('Tooltip target not found:', id);
      continue;
    }
    
    if (!btn.classList.contains('has-tooltip')) {
      btn.classList.add('has-tooltip');
    }
    let tooltipDiv = btn.querySelector('.custom-tooltip');
    if (!tooltipDiv) {
      tooltipDiv = document.createElement('div');
      tooltipDiv.className = 'custom-tooltip';
      tooltipDiv.id = 'tooltip_' + id;
      btn.appendChild(tooltipDiv);
    }
    
    if (!tooltipDiv.innerHTML || tooltipDiv.innerHTML.trim() === '') {
      tooltipDiv.innerHTML = text;
      count++;
    }
  }
  console.log('Attached', count, 'tooltips.');
}

async function loadFlowImageModels() {
  try {
    const res = await jsonFetch('/api/flow/image-models');
    const select = document.getElementById('flowImageModelSelect');
    if (res && res.models && select) {
      const savedVal = localStorage.getItem('flowkit_image_model');
      const currentVal = select.value;
      
      select.innerHTML = '';
      res.models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.value;
        opt.textContent = m.label;
        select.appendChild(opt);
      });
      
      let targetVal = savedVal || currentVal || 'GEM_PIX_2';
      if (!res.models.some(m => m.value === targetVal) && res.models.length > 0) {
        targetVal = res.models[0].value;
      }
      select.value = targetVal;
      
      if (!select.dataset.changeHandlerAttached) {
        select.dataset.changeHandlerAttached = 'true';
        select.addEventListener('change', (e) => {
          localStorage.setItem('flowkit_image_model', e.target.value);
          console.log('Saved selected image model to localStorage:', e.target.value);
        });
      }
      console.log('Successfully loaded flow image models into select dropdown:', res.models);
    }
  } catch (err) {
    console.error('Failed to load flow image models:', err);
  }
}

// ==========================================
// SEEDANCE VIDEO GEN (DREAMINA) AUTOMATION
// ==========================================

let seedanceBatchQueue = [];

function getSeedanceImageMode() {
  const hiddenInput = document.getElementById('cfg_seedance_image_mode');
  if (hiddenInput && hiddenInput.value) return hiddenInput.value;
  const activeBtn = document.querySelector('.seedance-mode-toggle.active');
  if (activeBtn) return activeBtn.getAttribute('data-mode') || 'subfolder';
  return localStorage.getItem('seedance_image_mode') || 'subfolder';
}
window.getSeedanceImageMode = getSeedanceImageMode;

function setSeedanceImageMode(mode) {
  const targetMode = mode || 'subfolder';
  const hiddenInput = document.getElementById('cfg_seedance_image_mode');
  if (hiddenInput) hiddenInput.value = targetMode;

  const toggleButtons = document.querySelectorAll('.seedance-mode-toggle');
  toggleButtons.forEach(btn => {
    const btnMode = btn.getAttribute('data-mode');
    if (btnMode === targetMode) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  const subfolderImgContainer = document.getElementById('seedanceSubfolderImgContainer');
  if (subfolderImgContainer) {
    subfolderImgContainer.style.display = (targetMode === 'subfolder') ? 'block' : 'none';
  }

  const charContainer = document.getElementById('seedanceCharSheetContainer');
  if (charContainer) {
    charContainer.style.display = (targetMode === 'character_sheet') ? 'block' : 'none';
  }
  localStorage.setItem('seedance_image_mode', targetMode);
}
window.setSeedanceImageMode = setSeedanceImageMode;

function getSeedanceClearMode() {
  const saved = localStorage.getItem('seedance_clear_mode');
  if (saved) return saved;
  const hiddenInput = document.getElementById('cfg_seedance_clear_mode');
  if (hiddenInput && hiddenInput.value) return hiddenInput.value;
  const activeBtn = document.querySelector('.seedance-clear-toggle.active');
  if (activeBtn) return activeBtn.getAttribute('data-clear') || 'both';
  return 'both';
}
window.getSeedanceClearMode = getSeedanceClearMode;

function setSeedanceClearMode(mode, saveToStorage = true) {
  const targetMode = mode || localStorage.getItem('seedance_clear_mode') || 'both';
  const hiddenInput = document.getElementById('cfg_seedance_clear_mode');
  if (hiddenInput) hiddenInput.value = targetMode;

  const toggleButtons = document.querySelectorAll('.seedance-clear-toggle');
  toggleButtons.forEach(btn => {
    const btnMode = btn.getAttribute('data-clear');
    if (btnMode === targetMode) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  if (saveToStorage) {
    localStorage.setItem('seedance_clear_mode', targetMode);
  }
  if (typeof updateSeedanceRunButtonUI === 'function') {
    updateSeedanceRunButtonUI();
  }
}
window.setSeedanceClearMode = setSeedanceClearMode;

async function triggerSeedanceImmediateClear(mode) {
  try {
    const res = await jsonFetch('/api/seedance/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode || 'both' })
    });
    if (res && res.ok) {
      writeConsoleLine(`[Seedance] ${res.message || 'ล้างข้อมูลบนเว็บ Dreamina สำเร็จ'}`, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') showToast(res.message || 'ล้างข้อมูลสำเร็จ', 'success');
    }
  } catch (err) {
    console.debug('Seedance immediate clear notice:', err.message);
  }
}
window.triggerSeedanceImmediateClear = triggerSeedanceImmediateClear;

// --- Seedance Preset Functions ---
async function loadSeedancePresets(presets) {
  const select = document.getElementById('seedancePresetSelect');
  if (!select) return;
  if (!presets) {
    try {
      const config = await jsonFetch('/api/config');
      presets = config.seedance_presets || {};
    } catch (e) {
      presets = {};
    }
  }
  const lastPreset = localStorage.getItem('seedance_last_preset') || '';
  const currentVal = select.value || lastPreset || '';
  select.innerHTML = '<option value="">-- เลือกหรือสร้าง Preset ใหม่ --</option>';
  if (presets && typeof presets === 'object') {
    Object.keys(presets).forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    });
  }
  if (currentVal && presets && presets[currentVal]) {
    select.value = currentVal;
    await applySeedancePreset(true);
  }
}
window.loadSeedancePresets = loadSeedancePresets;

async function saveSeedancePreset() {
  const currentKey = document.getElementById('seedancePresetSelect')?.value || '';
  const name = prompt('ระบุชื่อ Preset สำหรับ Seedance (หรือระบุชื่อเดิมเพื่อบันทึกทับ):', currentKey);
  if (!name || !name.trim()) return;
  const trimmedName = name.trim();

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.seedance_presets || {};
  const imageSubfolderVal = document.getElementById('cfg_seedance_image_subfolder')?.value?.trim() || 'images';

  presets[trimmedName] = {
    main_folder: document.getElementById('cfg_seedance_main_folder')?.value || '',
    subfolders: document.getElementById('cfg_seedance_subfolders')?.value || '',
    prompt_files: document.getElementById('cfg_seedance_prompt_files')?.value || '',
    image_mode: getSeedanceImageMode(),
    image_subfolder: imageSubfolderVal,
    clear_mode: getSeedanceClearMode(),
    character_sheet: document.getElementById('cfg_seedance_character_sheet')?.value || '',
    model: document.getElementById('cfg_seedance_model')?.value || 'fast',
    aspect_ratio: document.getElementById('cfg_seedance_aspect_ratio')?.value || '9:16',
    duration: document.getElementById('cfg_seedance_duration')?.value || 'auto',
    delay_min: parseFloat(document.getElementById('cfg_seedance_delay_min')?.value) || 5,
    delay_max: parseFloat(document.getElementById('cfg_seedance_delay_max')?.value) || 15,
    click_generate: document.getElementById('chkSeedanceClickSubmit')?.checked || false
  };

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'seedance_presets', value: presets })
    });
    await loadSeedancePresets(presets);
    const select = document.getElementById('seedancePresetSelect');
    if (select) select.value = trimmedName;
    localStorage.setItem('seedance_last_preset', trimmedName);
    localStorage.setItem('seedance_image_subfolder', imageSubfolderVal);
    writeConsoleLine(`💾 บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว`, 'success', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`บันทึก Preset "${trimmedName}" เรียบร้อยแล้ว!`, 'success');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการบันทึก Preset: ${e.message}`, 'error', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.saveSeedancePreset = saveSeedancePreset;

async function deleteSeedancePreset() {
  const select = document.getElementById('seedancePresetSelect');
  const currentName = select ? select.value : '';
  if (!currentName) {
    alert('กรุณาเลือก Preset ที่ต้องการลบ');
    return;
  }
  if (!confirm(`ยืนยันการลบ Preset "${currentName}" หรือไม่?`)) return;

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const presets = currentConfig.seedance_presets || {};
  delete presets[currentName];

  try {
    await jsonFetch('/api/config/set-default', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'seedance_presets', value: presets })
    });
    localStorage.removeItem('seedance_last_preset');
    await loadSeedancePresets(presets);
    writeConsoleLine(`🗑️ ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`ลบ Preset "${currentName}" เรียบร้อยแล้ว`, 'info');
  } catch (e) {
    writeConsoleLine(`เกิดข้อผิดพลาดในการลบ Preset: ${e.message}`, 'error', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`เกิดข้อผิดพลาด: ${e.message}`, 'error');
  }
}
window.deleteSeedancePreset = deleteSeedancePreset;

async function applySeedancePreset(silent = false) {
  const select = document.getElementById('seedancePresetSelect');
  const currentName = select ? select.value : '';
  if (!currentName) return;

  let currentConfig = {};
  try {
    currentConfig = await jsonFetch('/api/config');
  } catch (e) {
    console.error('Failed to fetch config:', e);
  }
  const preset = (currentConfig.seedance_presets || {})[currentName];
  if (!preset) return;

  if (document.getElementById('cfg_seedance_main_folder')) document.getElementById('cfg_seedance_main_folder').value = preset.main_folder || '';
  if (document.getElementById('cfg_seedance_subfolders')) document.getElementById('cfg_seedance_subfolders').value = preset.subfolders || '';
  if (document.getElementById('cfg_seedance_prompt_files')) document.getElementById('cfg_seedance_prompt_files').value = preset.prompt_files || '';
  if (document.getElementById('cfg_seedance_image_subfolder')) {
    const subVal = (preset.image_subfolder !== undefined && preset.image_subfolder !== null && preset.image_subfolder !== '') ? preset.image_subfolder : 'images';
    document.getElementById('cfg_seedance_image_subfolder').value = subVal;
    localStorage.setItem('seedance_image_subfolder', subVal);
  }
  if (preset.image_mode) {
    setSeedanceImageMode(preset.image_mode);
  }
  // Clear mode: prioritize user's last selected choice in localStorage
  const savedUserClearMode = localStorage.getItem('seedance_clear_mode');
  if (savedUserClearMode) {
    setSeedanceClearMode(savedUserClearMode, false);
  } else if (preset.clear_mode) {
    setSeedanceClearMode(preset.clear_mode, true);
  }
  if (document.getElementById('cfg_seedance_character_sheet')) {
    document.getElementById('cfg_seedance_character_sheet').value = preset.character_sheet || '';
    if (preset.character_sheet) localStorage.setItem('seedance_character_sheet', preset.character_sheet);
  }
  if (document.getElementById('cfg_seedance_model')) document.getElementById('cfg_seedance_model').value = preset.model || 'fast';
  if (document.getElementById('cfg_seedance_aspect_ratio')) document.getElementById('cfg_seedance_aspect_ratio').value = preset.aspect_ratio || '9:16';
  if (document.getElementById('cfg_seedance_duration')) document.getElementById('cfg_seedance_duration').value = preset.duration || 'auto';
  if (document.getElementById('cfg_seedance_delay_min')) document.getElementById('cfg_seedance_delay_min').value = preset.delay_min !== undefined ? preset.delay_min : 5;
  if (document.getElementById('cfg_seedance_delay_max')) document.getElementById('cfg_seedance_delay_max').value = preset.delay_max !== undefined ? preset.delay_max : 15;
  if (document.getElementById('chkSeedanceClickSubmit')) document.getElementById('chkSeedanceClickSubmit').checked = !!preset.click_generate;

  if (preset.main_folder) localStorage.setItem('seedance_main_folder', preset.main_folder);
  if (preset.subfolders) localStorage.setItem('seedance_subfolders', preset.subfolders);
  if (preset.prompt_files) localStorage.setItem('seedance_prompt_files', preset.prompt_files);
  localStorage.setItem('seedance_last_preset', currentName);

  updateSeedanceQuickBtnStyles();
  updateTooltips();
  if (typeof updateSeedanceSubfoldersSummary === 'function') updateSeedanceSubfoldersSummary();
  if (!silent) {
    writeConsoleLine(`🎯 โหลด Preset "${currentName}" เรียบร้อยแล้ว`, 'info', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`โหลด Preset "${currentName}" เรียบร้อยแล้ว!`, 'success');
  }
}
window.applySeedancePreset = applySeedancePreset;

async function applySeedanceDirectSettings(customOptions = {}) {
  const btn = document.getElementById('btnApplySeedanceSettings');
  const originalText = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ กำลังตั้งค่าบน Dreamina...</span>';
  }

  const model = customOptions.model || document.getElementById('cfg_seedance_model')?.value || 'fast';
  const aspectRatio = customOptions.aspect_ratio || document.getElementById('cfg_seedance_aspect_ratio')?.value || '9:16';
  const rawDur = customOptions.duration !== undefined ? customOptions.duration : (document.getElementById('cfg_seedance_duration')?.value || 'auto');
  const duration = (rawDur === 'auto' || rawDur === null || rawDur === undefined) ? 'auto' : parseInt(rawDur, 10);
  const promptText = customOptions.prompt_text !== undefined ? customOptions.prompt_text : '';
  const imagePaths = customOptions.image_paths !== undefined ? customOptions.image_paths : (customOptions.image_path ? [customOptions.image_path] : null);
  const imagePath = (imagePaths && imagePaths.length > 0) ? imagePaths[0] : (customOptions.image_path !== undefined ? customOptions.image_path : null);
  const clearImage = customOptions.clear_image !== undefined ? customOptions.clear_image : false;
  const clearMode = customOptions.clear_mode !== undefined ? customOptions.clear_mode : getSeedanceClearMode();
  const clickGenerate = customOptions.click_generate !== undefined ? customOptions.click_generate : false;

  const durDesc = duration === 'auto' ? 'Auto (ตามคลิป)' : `${duration}s`;
  const logParts = [`Model: ${model}`, `Ratio: ${aspectRatio}`, `Duration: ${durDesc}`];
  if (imagePaths && imagePaths.length > 0) logParts.push(`Images: ${imagePaths.length} files`);
  else if (imagePath) logParts.push(`Image: ${imagePath.split('/').pop()}`);
  else if (clearImage) logParts.push(`Clear Image`);
  if (promptText) logParts.push(`Prompt: ${promptText.substring(0, 30)}...`);

  writeConsoleLine(`[Seedance Direct] ⚡ กำลังส่งการตั้งค่าไปยัง Dreamina (${logParts.join(', ')})...`, 'info', 'seedanceConsole');

  try {
    const res = await jsonFetch('/api/seedance/apply-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model,
        aspect_ratio: aspectRatio,
        duration: duration,
        prompt_text: promptText,
        image_path: imagePath,
        image_paths: imagePaths,
        clear_image: clearImage,
        clear_mode: clearMode,
        click_generate: clickGenerate
      })
    });

    if (res && res.ok) {
      writeConsoleLine(`[Seedance Direct] ✅ ${res.message || 'ตั้งค่าบนเว็บ Dreamina สำเร็จ'}`, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') showToast('ตั้งค่าบน Dreamina สำเร็จ!', 'success');
    } else {
      const errMsg = res?.detail || res?.message || 'เกิดข้อผิดพลาดในการตั้งค่า';
      writeConsoleLine(`[Seedance Direct Error] ❌ ${errMsg}`, 'error', 'seedanceConsole');
      if (typeof showToast === 'function') showToast(`ตั้งค่าไม่สำเร็จ: ${errMsg}`, 'error');
    }
  } catch (err) {
    writeConsoleLine(`[Seedance Direct Error] ❌ ${err.message}`, 'error', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`Error: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText || '<span>⚡ นำการตั้งค่าไปใช้บน Dreamina</span>';
    }
  }
}
window.applySeedanceDirectSettings = applySeedanceDirectSettings;

function updateSeedanceQuickBtnStyles() {
  const curModel = document.getElementById('cfg_seedance_model')?.value;
  const curRatio = document.getElementById('cfg_seedance_aspect_ratio')?.value;
  const curDur = document.getElementById('cfg_seedance_duration')?.value;

  document.querySelectorAll('.seedance-quick-btn').forEach(btn => {
    const type = btn.getAttribute('data-type');
    const val = btn.getAttribute('data-val');
    let isActive = false;
    if (type === 'model' && val === curModel) isActive = true;
    if (type === 'ratio' && val === curRatio) isActive = true;
    if (type === 'duration' && val === curDur) isActive = true;

    if (isActive) {
      btn.style.background = 'linear-gradient(135deg, #7f5cff, #3aa0ff)';
      btn.style.borderColor = '#7f5cff';
      btn.style.fontWeight = 'bold';
    } else {
      btn.style.background = 'rgba(255,255,255,0.06)';
      btn.style.borderColor = 'rgba(255,255,255,0.1)';
      btn.style.fontWeight = 'normal';
    }
  });
}
window.updateSeedanceQuickBtnStyles = updateSeedanceQuickBtnStyles;

let seedanceStepIndex = -1;

function updateSeedanceRunButtonUI() {
    const isAuto = document.getElementById('chkSeedanceClickSubmit') ? document.getElementById('chkSeedanceClickSubmit').checked : true;
    const btn = document.getElementById('runSeedanceBatchBtn');
    const modeDesc = document.getElementById('seedanceModeDesc');
    const stopBtn = document.getElementById('btnSeedanceForceStop');
    if (!btn) return;

    const validItems = seedanceBatchQueue.filter(p => p.checked !== false && p.has_prompt);
    const total = validItems.length;

    const clearMode = getSeedanceClearMode();
    const clearDesc = clearMode === 'both' ? 'ล้างทั้งคู่หลังส่ง' : (clearMode === 'prompt' ? 'ล้าง Prompt หลังส่ง' : 'ล้างรูปหลังส่ง');

    if (isAuto) {
      if (modeDesc) {
        modeDesc.textContent = `⚡ โหมดอัตโนมัติ (${clearDesc}): ระบบจะส่งข้อมูลตามคิวและกด Generate บนเว็บ Dreamina ให้อัตโนมัติทุกรายการ`;
        modeDesc.style.color = '#34d399';
      }
      const textSpan = btn.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = `🚀 เริ่มรัน Seedance อัตโนมัติ (${total} Prompts)`;
      btn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
      btn.style.boxShadow = '0 4px 15px rgba(16, 185, 129, 0.3)';
      if (stopBtn) {
        stopBtn.innerHTML = '🛑 Force Stop';
      }
    } else {
      if (modeDesc) {
        modeDesc.textContent = `✍️ โหมดทีละขั้นตอน (${clearDesc}): เมื่อกดปุ่ม ระบบจะส่งข้อมูลของลำดับต่อไปลงบนเว็บ Dreamina และกด Generate ให้อัตโนมัติ`;
        modeDesc.style.color = '#c4b5fd';
      }
      const textSpan = btn.querySelector('.btn-text');
      if (seedanceStepIndex < 0) {
        if (textSpan) textSpan.textContent = `🚀 เริ่มวาง Prompt แรก (#1/${total || 0})`;
        btn.style.background = 'linear-gradient(135deg, #7f5cff, #3aa0ff)';
        btn.style.boxShadow = '0 4px 15px rgba(127, 92, 255, 0.3)';
      } else if (seedanceStepIndex + 1 < total) {
        const nextNum = seedanceStepIndex + 2;
        if (textSpan) textSpan.textContent = `➡️ วาง Prompt ถัดไป (#${nextNum}/${total})`;
        btn.style.background = 'linear-gradient(135deg, #8b5cf6, #ec4899)';
        btn.style.boxShadow = '0 4px 15px rgba(139, 92, 246, 0.35)';
      } else {
        if (textSpan) textSpan.textContent = `🎉 เสร็จสิ้นทุกคิวแล้ว (กดเพื่อเริ่มใหม่)`;
        btn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
        btn.style.boxShadow = '0 4px 15px rgba(16, 185, 129, 0.3)';
      }
      if (stopBtn) {
        stopBtn.innerHTML = '🔄 รีเซ็ตคิว';
      }
    }
  }
  window.updateSeedanceRunButtonUI = updateSeedanceRunButtonUI;

  window.seedanceExpandedFolders = window.seedanceExpandedFolders || new Set();

  function detectSeedancePromptDuration(item) {
    if (item && item.duration) return item.duration;
    const pFile = item?.prompt_file || '';
    const pText = item?.prompt_text || '';
    const sName = item?.subfolder_name || '';

    let m = pFile.match(/\b(5|10|15)\s*s(?:ec|econds?)?\b/i);
    if (m) return parseInt(m[1], 10);

    m = pText.match(/exactly\s+(5|10|15)\s*seconds?/i);
    if (m) return parseInt(m[1], 10);
    m = pText.match(/\b(5|10|15)\s*s\s+animation\b/i);
    if (m) return parseInt(m[1], 10);
    m = pText.match(/duration\s*[:=]\s*(5|10|15)\b/i);
    if (m) return parseInt(m[1], 10);
    m = pText.match(/0s?\s*[-–]\s*(5|10|15)(?:\.0)?s\b/i);
    if (m) return parseInt(m[1], 10);

    m = sName.match(/\b(5|10|15)\s*s\b/i);
    if (m) return parseInt(m[1], 10);
    if (/\b60\s*s\b/i.test(sName)) return 15;

    return 15;
  }
  window.detectSeedancePromptDuration = detectSeedancePromptDuration;

  function renderSeedanceQueue() {
    const container = document.getElementById('seedanceQueueList');
    const badge = document.getElementById('seedancePromptCountBadge');
    const overBadgeHeader = document.getElementById('seedanceOver4000Badge');
    if (!container) return;

    if (seedanceBatchQueue.length === 0) {
      container.innerHTML = `
        <div id="seedanceEmptyPlaceholder" style="text-align: center; padding: 40px 20px; color: rgba(255,255,255,0.4); font-size: 0.9rem; border: 1px dashed rgba(255,255,255,0.1); border-radius: 12px;">
          ยังไม่มีข้อมูล Prompt — กรุณาเลือกโฟลเดอร์แล้วกด <strong>"🔍 สแกนหาไฟล์ Prompt"</strong>
        </div>
      `;
      if (badge) badge.textContent = '0 Prompts Ready';
      if (overBadgeHeader) overBadgeHeader.style.display = 'none';
      updateSeedanceRunButtonUI();
      return;
    }

    // Always float items with prompt_text > 4000 characters to the top
    seedanceBatchQueue.sort((a, b) => {
      const aOver = ((a.prompt_text || '').length > 4000);
      const bOver = ((b.prompt_text || '').length > 4000);
      if (aOver && !bOver) return -1;
      if (!aOver && bOver) return 1;
      const aNum = (a.num !== undefined && a.num !== null) ? Number(a.num) : 999999;
      const bNum = (b.num !== undefined && b.num !== null) ? Number(b.num) : 999999;
      if (aNum !== bNum) return aNum - bNum;
      return (a.id || 0) - (b.id || 0);
    });

    const validCount = seedanceBatchQueue.filter(p => p.has_prompt && p.checked !== false).length;
    const over4000Count = seedanceBatchQueue.filter(p => (p.prompt_text || '').length > 4000).length;

    if (badge) {
      badge.textContent = `${validCount}/${seedanceBatchQueue.length} Prompts Ready`;
    }
    if (overBadgeHeader) {
      if (over4000Count > 0) {
        overBadgeHeader.style.display = 'inline-block';
        overBadgeHeader.textContent = `⚠️ เกิน 4,000 ตัวอักษร (${over4000Count} รายการ)`;
      } else {
        overBadgeHeader.style.display = 'none';
      }
    }

    container.innerHTML = '';
    const isAuto = document.getElementById('chkSeedanceClickSubmit') ? document.getElementById('chkSeedanceClickSubmit').checked : true;

    // Group items by folder into compact chips like #seedanceSubfoldersSummary
    const folderMap = new Map();
    seedanceBatchQueue.forEach((item, index) => {
      const fKey = item.subfolder_name || (item.num !== undefined && item.num !== null ? String(item.num) : `${index + 1}`);
      if (!folderMap.has(fKey)) {
        folderMap.set(fKey, {
          folderName: fKey,
          num: item.num,
          items: []
        });
      }
      folderMap.get(fKey).items.push({ item, index });
    });
    const folderGroups = Array.from(folderMap.values());

    // Summary header line: e.g. 📁 3 โฟลเดอร์ | 📝 รวม 6 ไฟล์ animation prompt | ✓ เลือกแล้ว 6 รายการ
    const headerSummary = document.createElement('div');
    headerSummary.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; padding-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.08); flex-wrap: wrap; gap: 8px;';
    headerSummary.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 0.84rem;">
        <span style="font-weight: 600; color: #a5b4fc;">📁 ${folderGroups.length} โฟลเดอร์</span>
        <span style="color: rgba(255,255,255,0.3);">|</span>
        <span style="font-weight: 600; color: #38bdf8;">📝 รวม ${seedanceBatchQueue.length} ไฟล์ animation prompt</span>
        <span style="color: rgba(255,255,255,0.3);">|</span>
        <span style="font-weight: 600; color: #34d399;">✓ เลือกแล้ว ${validCount} รายการ</span>
      </div>
    `;
    container.appendChild(headerSummary);

    // Compact flex-wrap chips container
    const chipsContainer = document.createElement('div');
    chipsContainer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px; max-height: 480px; overflow-y: auto; padding: 2px 0; align-items: flex-start;';

    folderGroups.forEach((group) => {
      const hasCurrentStep = group.items.some(x => !isAuto && seedanceStepIndex === x.index);
      const hasCompletedStep = group.items.every(x => !isAuto && seedanceStepIndex > x.index);
      const isOver4000 = group.items.some(x => (x.item.prompt_text || '').length > 4000);
      const hasLocalVideo = group.items.some(x => x.item.local_video_exists);
      const allChecked = group.items.every(x => x.item.checked !== false);
      const someChecked = group.items.some(x => x.item.checked !== false);

      const chipWrapper = document.createElement('div');
      chipWrapper.style.cssText = 'display: inline-flex; flex-direction: column; gap: 4px;';
      if (group.num !== undefined && group.num !== null) {
        chipWrapper.setAttribute('data-num', group.num);
      }
      chipWrapper.id = `seedance-folder-chip-${group.folderName}`;

      const chip = document.createElement('div');
      chip.className = 'seedance-queue-chip';
      // Assign seedance-card-${index} to the primary item for backward compatibility
      chip.id = `seedance-card-${group.items[0].index}`;
      chip.setAttribute('data-folder', group.folderName);

      let chipBg = allChecked ? 'rgba(99, 102, 241, 0.15)' : (someChecked ? 'rgba(99, 102, 241, 0.08)' : 'rgba(0, 0, 0, 0.25)');
      let chipBorder = allChecked ? '1px solid rgba(129, 140, 248, 0.35)' : (someChecked ? '1px dashed rgba(129, 140, 248, 0.45)' : '1px solid rgba(255, 255, 255, 0.1)');
      let chipShadow = 'none';

      if (hasCurrentStep) {
        chipBg = 'rgba(139, 92, 246, 0.25)';
        chipBorder = '1px solid #c084fc';
        chipShadow = '0 0 10px rgba(168, 85, 247, 0.4)';
      } else if (hasCompletedStep) {
        chipBg = 'rgba(16, 185, 129, 0.1)';
        chipBorder = '1px solid rgba(16, 185, 129, 0.4)';
      } else if (isOver4000) {
        chipBg = 'rgba(239, 68, 68, 0.12)';
        chipBorder = '1px solid rgba(239, 68, 68, 0.45)';
      }

      chip.style.cssText = `display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 6px; background: ${chipBg}; border: ${chipBorder}; box-shadow: ${chipShadow}; font-size: 0.8rem; cursor: pointer; user-select: none; transition: all 0.2s ease; opacity: ${allChecked || someChecked ? '1' : '0.55'};`;

      // Checkbox for the entire folder
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = allChecked;
      chk.indeterminate = someChecked && !allChecked;
      chk.style.cssText = 'width: 15px; height: 15px; cursor: pointer; accent-color: #7f5cff; margin: 0;';
      chk.title = 'คลิกเพื่อเลือกหรือยกเลิกทั้งโฟลเดอร์นี้';
      chk.addEventListener('click', (e) => e.stopPropagation());
      chk.addEventListener('change', (e) => {
        const checked = e.target.checked;
        group.items.forEach(x => { x.item.checked = checked; });
        renderSeedanceQueue();
      });
      chip.appendChild(chk);

      // Folder label and count: e.g. 📁 6: 2 files
      const labelGroup = document.createElement('span');
      labelGroup.style.cssText = 'display: inline-flex; align-items: center; gap: 5px;';
      const countText = `${group.items.length} ${group.items.length === 1 ? 'file' : 'files'}`;
      labelGroup.innerHTML = `
        <span style="color: ${isOver4000 ? '#fca5a5' : '#c4b5fd'}; font-weight: 600;">📁 ${group.folderName}:</span>
        <span style="color: #38bdf8; font-weight: 700;">${countText}</span>
      `;
      chip.appendChild(labelGroup);

      if (isOver4000) {
        const overSpan = document.createElement('span');
        overSpan.style.cssText = 'color: #ef4444; font-size: 0.72rem; font-weight: bold; background: rgba(239, 68, 68, 0.2); padding: 1px 4px; border-radius: 4px;';
        overSpan.textContent = '⚠️ >4k';
        chip.appendChild(overSpan);
      }
      if (hasLocalVideo) {
        const vidSpan = document.createElement('span');
        vidSpan.style.cssText = 'color: #34d399; font-size: 0.72rem; font-weight: 600;';
        vidSpan.textContent = '🟢 MP4';
        chip.appendChild(vidSpan);
      }

      // Duration badge on folder chip
      const groupDurations = Array.from(new Set(group.items.map(x => x.item.duration || detectSeedancePromptDuration(x.item) || 15)));
      const groupDurText = groupDurations.length === 1 ? `${groupDurations[0]}s` : groupDurations.map(d => `${d}s`).join('/');
      const durSpan = document.createElement('span');
      durSpan.style.cssText = 'color: #fbbf24; font-size: 0.72rem; font-weight: 600; background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.3); padding: 1px 4px; border-radius: 4px;';
      durSpan.textContent = `⏱️ ${groupDurText}`;
      chip.appendChild(durSpan);

      const isExpanded = window.seedanceExpandedFolders && window.seedanceExpandedFolders.has(group.folderName);
      const arrowSpan = document.createElement('span');
      arrowSpan.style.cssText = 'color: rgba(255,255,255,0.4); font-size: 0.7rem; margin-left: 1px;';
      arrowSpan.textContent = isExpanded ? '▾' : '▸';
      chip.appendChild(arrowSpan);

      // Tooltip listing all files in the folder
      const tooltipLines = group.items.map(x => {
        const it = x.item;
        const shot = it.total_prompts > 1 ? ` (ช็อต ${it.sub_index || 1}/${it.total_prompts})` : '';
        const chkMark = it.checked !== false ? '✓' : '✗';
        return `[${chkMark}] #${x.index + 1} 📝 ${it.prompt_file}${shot}`;
      }).join('\n');
      chip.title = `📁 โฟลเดอร์ ${group.folderName} (${countText}):\n${tooltipLines}\n(คลิกชิปเพื่อขยาย/ย่อรายการไฟล์ย่อย)`;

      // Click chip to toggle expansion of sub-item pills
      chip.addEventListener('click', (e) => {
        if (e.target.tagName && e.target.tagName.toLowerCase() === 'input') return;
        window.seedanceExpandedFolders = window.seedanceExpandedFolders || new Set();
        if (window.seedanceExpandedFolders.has(group.folderName)) {
          window.seedanceExpandedFolders.delete(group.folderName);
        } else {
          window.seedanceExpandedFolders.add(group.folderName);
        }
        renderSeedanceQueue();
      });
      chipWrapper.appendChild(chip);

      // Render expandable sub-items drawer if expanded
      if (isExpanded) {
        const drawer = document.createElement('div');
        drawer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 5px; padding: 4px 8px; background: rgba(15, 23, 42, 0.6); border: 1px solid rgba(127, 92, 255, 0.25); border-radius: 6px; margin-top: 2px;';
        group.items.forEach(x => {
          const it = x.item;
          const subCard = document.createElement('div');
          subCard.id = `seedance-card-${x.index}`;
          subCard.className = 'seedance-queue-card';
          const isSubCurrent = !isAuto && seedanceStepIndex === x.index;
          const isSubCompleted = !isAuto && seedanceStepIndex > x.index;
          const subOver4000 = (it.prompt_text || '').length > 4000;

          let subBg = it.checked !== false ? 'rgba(56, 189, 248, 0.1)' : 'rgba(0, 0, 0, 0.3)';
          let subBorder = it.checked !== false ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid rgba(255, 255, 255, 0.1)';
          if (isSubCurrent) {
            subBg = 'rgba(139, 92, 246, 0.2)';
            subBorder = '1px solid #c084fc';
          } else if (isSubCompleted) {
            subBg = 'rgba(16, 185, 129, 0.1)';
            subBorder = '1px solid rgba(16, 185, 129, 0.4)';
          } else if (subOver4000) {
            subBg = 'rgba(239, 68, 68, 0.15)';
            subBorder = '1px solid rgba(239, 68, 68, 0.4)';
          }

          subCard.style.cssText = `display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 5px; background: ${subBg}; border: ${subBorder}; font-size: 0.74rem;`;

          const subChk = document.createElement('input');
          subChk.type = 'checkbox';
          subChk.checked = it.checked !== false;
          subChk.style.cssText = 'width: 13px; height: 13px; cursor: pointer; accent-color: #7f5cff; margin: 0;';
          subChk.addEventListener('change', (e) => {
            it.checked = e.target.checked;
            renderSeedanceQueue();
          });
          subCard.appendChild(subChk);

          const shotText = it.total_prompts > 1 ? ` (${it.sub_index}/${it.total_prompts})` : '';
          const itDur = it.duration || detectSeedancePromptDuration(it) || 15;
          const durBadge = `<span style="background: rgba(245, 158, 11, 0.18); border: 1px solid rgba(245, 158, 11, 0.35); color: #fbbf24; font-size: 0.68rem; padding: 0px 4px; border-radius: 4px; font-weight: 600;">⏱️ ${itDur}s</span>`;
          const subContent = document.createElement('span');
          subContent.style.cssText = 'display: inline-flex; align-items: center; gap: 4px;';
          subContent.innerHTML = `
            <span style="color: #c4b5fd; font-weight: 700;">#${x.index + 1}</span>
            <span style="color: #38bdf8; font-family: monospace;">📝 ${it.prompt_file}</span>
            <span style="color: #a78bfa;">${shotText}</span>
            ${durBadge}
          `;
          subCard.appendChild(subContent);
          drawer.appendChild(subCard);
        });
        chipWrapper.appendChild(drawer);
      } else {
        // When collapsed, provide fallback anchors so target IDs exist
        group.items.forEach(x => {
          if (x.index !== group.items[0].index) {
            const hiddenAnchor = document.createElement('span');
            hiddenAnchor.id = `seedance-card-${x.index}`;
            hiddenAnchor.style.display = 'none';
            chipWrapper.appendChild(hiddenAnchor);
          }
        });
      }

      chipsContainer.appendChild(chipWrapper);
    });

    container.appendChild(chipsContainer);
    updateSeedanceRunButtonUI();
  }
  window.renderSeedanceQueue = renderSeedanceQueue;

  let seedanceSummaryDebounceTimer = null;

  async function updateSeedanceSubfoldersSummary() {
    const container = document.getElementById('seedanceSubfoldersSummary');
    if (!container) return;

    const mainFolder = document.getElementById('cfg_seedance_main_folder')?.value.trim() || localStorage.getItem('seedance_main_folder') || '';
    const subfoldersStr = document.getElementById('cfg_seedance_subfolders')?.value.trim() || '';
    const promptFilesStr = document.getElementById('cfg_seedance_prompt_files')?.value.trim() || '';

    if (!mainFolder) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    container.style.display = 'block';
    container.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px; color: rgba(255,255,255,0.6);">
        <span class="spin">⏳</span> กำลังตรวจสอบจำนวนไฟล์ animation prompt...
      </div>
    `;

    try {
      const res = await jsonFetch('/api/seedance/subfolders-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: subfoldersStr,
          prompt_files_str: promptFilesStr
        })
      });

      if (!res.ok || !res.folders) {
        container.innerHTML = `
          <div style="color: #f87171; display: flex; align-items: center; gap: 6px;">
            <span>⚠️</span> ${res.error || 'ไม่สามารถตรวจสอบโฟลเดอร์ได้'}
          </div>
        `;
        return;
      }

      if (res.folders.length === 0) {
        const filterDesc = [subfoldersStr ? `โฟลเดอร์: ${subfoldersStr}` : '', promptFilesStr ? `ไฟล์: ${promptFilesStr}` : ''].filter(Boolean).join(', ') || 'ทั้งหมด';
        container.innerHTML = `
          <div style="color: rgba(255,255,255,0.5);">
            ℹ️ ไม่พบโฟลเดอร์ย่อยหรือไฟล์ที่ตรงกับเงื่อนไขที่ระบุ (${filterDesc})
          </div>
        `;
        return;
      }

      const chipsHtml = res.folders.map(f => {
        const fileNames = f.prompt_files && f.prompt_files.length > 0
          ? `ไฟล์ animation prompt:\n- ${f.prompt_files.join('\n- ')}`
          : 'ไม่พบไฟล์ animation prompt (.md, .txt)';
        const countText = `${f.prompt_file_count} ${f.prompt_file_count === 1 ? 'file' : 'files'}`;
        if (f.prompt_file_count > 0) {
          return `
            <span style="display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 6px; background: rgba(99, 102, 241, 0.15); border: 1px solid rgba(129, 140, 248, 0.3); font-size: 0.78rem; cursor: default;" title="${fileNames}">
              <span style="color: #c4b5fd; font-weight: 600;">📁 ${f.name}:</span>
              <span style="color: #38bdf8; font-weight: 700;">${countText}</span>
            </span>
          `;
        } else {
          return `
            <span style="display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.35); font-size: 0.78rem; cursor: default;" title="${fileNames}">
              <span style="color: #fca5a5; font-weight: 600;">📁 ${f.name}:</span>
              <span style="color: #ef4444; font-weight: 700;">0 files</span>
            </span>
          `;
        }
      }).join('');

      container.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.08);">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <span style="font-weight: 600; color: #a5b4fc;">📁 ${res.total_folders} โฟลเดอร์</span>
            <span style="color: rgba(255,255,255,0.3);">|</span>
            <span style="font-weight: 600; color: #38bdf8;">📝 รวม ${res.total_prompt_files} ไฟล์ animation prompt</span>
          </div>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px; max-height: 140px; overflow-y: auto; padding: 2px 0;">
          ${chipsHtml}
        </div>
      `;
    } catch (err) {
      console.warn('Failed to update seedance subfolders summary:', err);
      container.innerHTML = `
        <div style="color: #f87171; display: flex; align-items: center; gap: 6px;">
          <span>⚠️</span> ไม่สามารถตรวจสอบโฟลเดอร์ได้: ${err.message}
        </div>
      `;
    }
  }
  window.updateSeedanceSubfoldersSummary = updateSeedanceSubfoldersSummary;

  function debouncedUpdateSeedanceSubfoldersSummary() {
    if (seedanceSummaryDebounceTimer) clearTimeout(seedanceSummaryDebounceTimer);
    seedanceSummaryDebounceTimer = setTimeout(() => {
      updateSeedanceSubfoldersSummary();
    }, 300);
  }
  window.debouncedUpdateSeedanceSubfoldersSummary = debouncedUpdateSeedanceSubfoldersSummary;

  async function scanSeedanceBatch() {
    const mainFolder = document.getElementById('cfg_seedance_main_folder')?.value.trim() || '';
    const subfoldersStr = document.getElementById('cfg_seedance_subfolders')?.value.trim() || '';
    const promptFilesStr = document.getElementById('cfg_seedance_prompt_files')?.value.trim() || '';
    const imageMode = getSeedanceImageMode();
    const characterSheetPath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
    const imageSubfolder = document.getElementById('cfg_seedance_image_subfolder')?.value.trim() || 'images';

    if (!mainFolder) {
      alert('กรุณาระบุหรือเลือกโฟลเดอร์หลักก่อน');
      return;
    }

    const scanBtn = document.getElementById('btnScanSeedanceBatch');
    const origBtnHtml = scanBtn ? scanBtn.querySelector('.btn-text')?.innerHTML || scanBtn.innerHTML : '';

    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.classList.add('loading');
      const textSpan = scanBtn.querySelector('.btn-text');
      if (textSpan) {
        textSpan.textContent = '⏳ กำลังสแกนหาไฟล์ Prompt...';
      }
    }

    seedanceStepIndex = -1;
    const filterDesc = [subfoldersStr ? `โฟลเดอร์: ${subfoldersStr}` : 'ทุกโฟลเดอร์', promptFilesStr ? `ไฟล์: ${promptFilesStr}` : 'ทุกไฟล์'].join(', ');
    writeConsoleLine(`[Seedance Scanner] กำลังสแกนหาไฟล์ Prompt ใน "${mainFolder}" (${filterDesc}, Mode: ${imageMode}, โฟลเดอร์รูป: ${imageSubfolder})...`, 'system', 'seedanceConsole');

    try {
      const res = await jsonFetch('/api/seedance/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: subfoldersStr,
          prompt_files_str: promptFilesStr,
          image_mode: imageMode,
          character_sheet_path: characterSheetPath,
          image_subfolder: imageSubfolder
        })
      });

      if (res.ok && res.items) {
        seedanceBatchQueue = res.items;
        renderSeedanceQueue();
        const imgCount = res.items.filter(i => i.has_image).length;
        const overCount = res.items.filter(i => (i.prompt_text || '').length > 4000).length;
        let logMsg = `[Seedance Scanner] ✅ สแกนพบทั้งหมด ${res.total} โฟลเดอร์ (Prompt ${res.valid_count} รายการ, รูปภาพ ${imgCount} รายการ)`;
        if (overCount > 0) {
          logMsg += ` ⚠️ พบรายการเกิน 4,000 ตัวอักษร ${overCount} รายการ (เลื่อนขึ้นบนสุด)`;
        }
        writeConsoleLine(logMsg, overCount > 0 ? 'warning' : 'success', 'seedanceConsole');
      } else {
        writeConsoleLine(`[Seedance Scanner Error] ${res.detail || 'ไม่พบข้อมูล'}`, 'error', 'seedanceConsole');
      }
    } catch (err) {
      writeConsoleLine(`[Seedance Scanner Error] ${err.message}`, 'error', 'seedanceConsole');
    } finally {
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.classList.remove('loading');
        const textSpan = scanBtn.querySelector('.btn-text');
        if (textSpan) {
          textSpan.innerHTML = origBtnHtml || '🔍 สแกนหาไฟล์ Prompt (*prompt*.md)';
        }
      }
    }
  }
  window.scanSeedanceBatch = scanSeedanceBatch;

  function clearSeedanceBatch() {
    seedanceBatchQueue = [];
    seedanceStepIndex = -1;
    renderSeedanceQueue();
    updateSeedanceRunButtonUI();
    const progressContainer = document.getElementById('seedanceProgressContainer');
    if (progressContainer) progressContainer.classList.add('hidden');
    writeConsoleLine('ล้างรายการคิวทั้งหมดเรียบร้อยแล้ว', 'info', 'seedanceConsole');
  }
  window.clearSeedanceBatch = clearSeedanceBatch;

  // --- Quick Select & Download by Number Helpers ---
  function parseNumberListOrRange(str) {
    if (!str || typeof str !== 'string') return [];
    const res = new Set();
    const parts = str.split(/[,;\s]+/);
    for (const part of parts) {
      if (!part) continue;
      if (part.includes('-')) {
        const subParts = part.split('-').map(x => parseInt(x.trim(), 10));
        if (subParts.length === 2 && !isNaN(subParts[0]) && !isNaN(subParts[1])) {
          const min = Math.min(subParts[0], subParts[1]);
          const max = Math.max(subParts[0], subParts[1]);
          for (let i = min; i <= max; i++) res.add(i);
        }
      } else {
        const n = parseInt(part, 10);
        if (!isNaN(n)) res.add(n);
      }
    }
    return Array.from(res);
  }

  function selectSeedanceByNumber(numberQuery, autoScroll = true) {
    const feedback = document.getElementById('seedanceNumberSelectFeedback');
    const query = (numberQuery || '').trim();

    if (!query) {
      if (feedback) {
        feedback.innerHTML = '<span style="color: rgba(255,255,255,0.5);">💡 พิมพ์หมายเลขโฟลเดอร์ (เช่น 211 หรือ 211, 215, 220-225) เพื่อเลือกรายการทันที</span>';
      }
      return [];
    }

    if (!seedanceBatchQueue || seedanceBatchQueue.length === 0) {
      if (feedback) {
        feedback.innerHTML = '<span style="color: #fbbf24;">⚠️ ยังไม่มีรายการในระบบ กรุณากดปุ่ม <strong>"📚 รวบรวม Prompt ทั้งหมด"</strong> ก่อน</span>';
      }
      return [];
    }

    const targetNumbers = parseNumberListOrRange(query);
    const matchedIndices = [];

    seedanceBatchQueue.forEach((item, idx) => {
      let isMatch = false;
      const itemNum = (item.num !== undefined && item.num !== null) ? Number(item.num) : null;
      const nameStr = (item.subfolder_name || '').toLowerCase();

      if (targetNumbers.length > 0) {
        if (itemNum !== null && targetNumbers.includes(itemNum)) {
          isMatch = true;
        } else {
          for (const tn of targetNumbers) {
            if (nameStr.startsWith(`${tn} -`) || nameStr.startsWith(`${tn}-`) || nameStr.startsWith(`${tn} `) || nameStr === `${tn}`) {
              isMatch = true;
              break;
            }
          }
        }
      } else {
        if (nameStr.includes(query.toLowerCase())) {
          isMatch = true;
        }
      }

      if (isMatch) {
        item.checked = true;
        matchedIndices.push(idx);
      } else {
        item.checked = false;
      }
    });

    renderSeedanceQueue();

    if (matchedIndices.length > 0) {
      const matchedItems = matchedIndices.map(i => seedanceBatchQueue[i]);
      const previewText = matchedItems.length === 1 
        ? matchedItems[0].subfolder_name 
        : `${matchedItems.length} รายการ (${matchedItems.slice(0, 3).map(m => m.subfolder_name).join(', ')}${matchedItems.length > 3 ? '...' : ''})`;

      if (feedback) {
        feedback.innerHTML = `
          <span style="color: #34d399; font-weight: bold; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span>🎯 เลือกแล้ว:</span>
            <span style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); padding: 2px 8px; border-radius: 6px; color: #a7f3d0;">${previewText}</span>
          </span>
        `;
      }

      if (autoScroll) {
        setTimeout(() => {
          const matchedItem = seedanceBatchQueue[matchedIndices[0]];
          const folderChip = matchedItem ? document.getElementById(`seedance-folder-chip-${matchedItem.subfolder_name}`) : null;
          const targetCard = document.getElementById(`seedance-card-${matchedIndices[0]}`);
          const pulseTarget = (folderChip && (!targetCard || targetCard.offsetParent === null)) ? folderChip : (targetCard || folderChip);
          if (pulseTarget) {
            pulseTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
            pulseTarget.classList.add('seedance-highlight-pulse');
            setTimeout(() => pulseTarget.classList.remove('seedance-highlight-pulse'), 3000);
          }
        }, 60);
      }
      return matchedItems;
    } else {
      if (feedback) {
        feedback.innerHTML = `<span style="color: #f87171;">⚠️ ไม่พบโฟลเดอร์หมายเลข "${query}" ในระบบ (ลองกด '📚 รวบรวม Prompt ทั้งหมด')</span>`;
      }
      return [];
    }
  }
  window.selectSeedanceByNumber = selectSeedanceByNumber;

  function clearSeedanceNumberSelection() {
    const input = document.getElementById('seedanceNumberSelectInput');
    if (input) input.value = '';
    seedanceBatchQueue.forEach(item => item.checked = true);
    renderSeedanceQueue();
    const feedback = document.getElementById('seedanceNumberSelectFeedback');
    if (feedback) {
      feedback.innerHTML = '<span style="color: rgba(255,255,255,0.5);">💡 พิมพ์หมายเลขโฟลเดอร์ (เช่น 211 หรือ 211, 215, 220-225) เพื่อเลือกรายการทันที</span>';
    }
  }
  window.clearSeedanceNumberSelection = clearSeedanceNumberSelection;

  async function scanAllSeedancePrompts() {
    const subfoldersInput = document.getElementById('cfg_seedance_subfolders');
    if (subfoldersInput) subfoldersInput.value = '';
    writeConsoleLine('[Seedance] 📚 สแกนรวบรวม Prompt ทั้งหมดในโฟลเดอร์หลัก...', 'system', 'seedanceConsole');
    await scanSeedanceBatch();
    const input = document.getElementById('seedanceNumberSelectInput');
    if (input && input.value.trim()) {
      selectSeedanceByNumber(input.value.trim(), true);
    }
  }
  window.scanAllSeedancePrompts = scanAllSeedancePrompts;

  async function downloadSeedanceItems(itemsToDownload) {
    if (!itemsToDownload || itemsToDownload.length === 0) {
      alert('ไม่มีรายการที่เลือกสำหรับดาวน์โหลด กรุณาเลือกรายการก่อน');
      return;
    }

    const count = itemsToDownload.length;
    const names = itemsToDownload.map(i => i.subfolder_name).slice(0, 3).join(', ');
    const displayLabel = count === 1 ? itemsToDownload[0].subfolder_name : `${count} รายการ (${names}${count > 3 ? '...' : ''})`;

    writeConsoleLine(`[Seedance Downloader] 🚀 กำลังเริ่มดาวน์โหลด ${displayLabel} บน Dreamina...`, 'system', 'seedanceConsole');

    const dlBtn = document.getElementById('btnSeedanceDownloadSelected');
    if (dlBtn) {
      dlBtn.disabled = true;
      dlBtn.innerHTML = '⏳ กำลังดาวน์โหลด...';
    }

    try {
      const res = await jsonFetch('/api/seedance/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: itemsToDownload,
          save_to_subfolder: true
        })
      });

      if (res.ok) {
        writeConsoleLine(`[Seedance Downloader] ✅ ดาวน์โหลดเสร็จสิ้น ${res.success_count}/${res.total} รายการ`, 'success', 'seedanceConsole');
        if (res.results) {
          res.results.forEach(r => {
            if (r.ok) {
              const savedStr = r.saved_file ? ` (บันทึกไฟล์: ${r.saved_file})` : '';
              writeConsoleLine(`  - ✅ [${r.num || '-'}] ${r.name}: ดาวน์โหลดสำเร็จ${savedStr}`, 'success', 'seedanceConsole');
            } else {
              writeConsoleLine(`  - ⚠️ [${r.num || '-'}] ${r.name}: ${r.detail || 'เกิดข้อผิดพลาด'}`, 'warning', 'seedanceConsole');
            }
          });
        }
      } else {
        writeConsoleLine(`[Seedance Downloader Error] ${res.detail || 'ไม่สามารถดาวน์โหลดได้'}`, 'error', 'seedanceConsole');
        alert(`ดาวน์โหลดไม่สำเร็จ: ${res.detail || 'ไม่พบวิดีโอบน Dreamina'}`);
      }
    } catch (err) {
      writeConsoleLine(`[Seedance Downloader Error] ${err.message}`, 'error', 'seedanceConsole');
      alert(`ดาวน์โหลดผิดพลาด: ${err.message}`);
    } finally {
      if (dlBtn) {
        dlBtn.disabled = false;
        dlBtn.innerHTML = '<span class="btn-text">📥 สั่งดาวน์โหลดบน Dreamina</span><div class="custom-tooltip" id="tooltip_btnSeedanceDownloadSelected">สั่งดาวน์โหลดวิดีโอบนเว็บ Dreamina ตามรายการที่เลือกไว้ พร้อมบันทึกไฟล์ MP4 ลงในโฟลเดอร์ย่อยโดยตรง</div>';
      }
    }
  }
  window.downloadSeedanceItems = downloadSeedanceItems;

  // --- Standalone Search & Download by Number (2-Column: Local vs Web) ---
  let seedanceSearchFoundItems = [];

  function updateSeedanceSearchHeaderBadge(localCount, webCount, isSearchingWeb = false) {
    const countBadge = document.getElementById('seedanceSearchCountBadge');
    if (!countBadge) return;
    countBadge.style.display = 'inline-flex';
    countBadge.style.alignItems = 'center';
    countBadge.style.gap = '8px';

    const items = seedanceSearchFoundItems || [];
    const uniqueFolders = new Set(items.map(i => i.subfolder_name || i.name)).size;
    const hasSubItems = items.length > uniqueFolders && uniqueFolders > 0;
    const localLabel = hasSubItems
      ? `💻 ในเครื่อง: ${uniqueFolders} โฟลเดอร์ (${items.length} รายการ)`
      : `💻 ในเครื่อง: ${localCount} รายการ`;

    if (isSearchingWeb) {
      countBadge.innerHTML = `<span style="color: #c4b5fd;">${localLabel}</span> <span style="color: rgba(255,255,255,0.3);">|</span> <span style="color: #93c5fd;">🌐 กำลังหาบนเว็บ... (พบ ${webCount})</span>`;
      countBadge.style.background = 'rgba(59, 130, 246, 0.15)';
      countBadge.style.borderColor = 'rgba(59, 130, 246, 0.35)';
      countBadge.style.color = '#93c5fd';
    } else {
      countBadge.innerHTML = `<span style="color: #c4b5fd;">${localLabel}</span> <span style="color: rgba(255,255,255,0.3);">|</span> <span style="color: #34d399;">🌐 บนเว็บ: ${webCount} คลิป</span>`;
      countBadge.style.background = 'rgba(16, 185, 129, 0.15)';
      countBadge.style.borderColor = 'rgba(16, 185, 129, 0.35)';
      countBadge.style.color = '#34d399';
    }
  }

  function updateSeedanceWebItemStatus(idx, state, item = null) {
    const row = document.getElementById(`seedance-row-${idx}`);
    const badge = document.getElementById(`seedance-web-badge-${idx}`);
    const matchInfo = document.getElementById(`seedance-web-match-info-${idx}`);
    const promptBox = document.getElementById(`seedance-web-prompt-box-${idx}`);
    if (!badge) return;

    if (state === 'waiting') {
      badge.textContent = '⏳ รอค้นหา';
      badge.style.background = 'rgba(255, 255, 255, 0.08)';
      badge.style.color = 'rgba(255, 255, 255, 0.6)';
      badge.style.border = '1px solid rgba(255, 255, 255, 0.15)';
      if (matchInfo) matchInfo.textContent = '';
      if (promptBox) promptBox.innerHTML = '<div style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.4); padding: 4px 0;">(รอเริ่มค้นหาบนเว็บ)</div>';
      if (row) row.style.background = 'transparent';
    } else if (state === 'searching') {
      badge.textContent = '🔍 กำลังค้นหา...';
      badge.style.background = 'rgba(59, 130, 246, 0.2)';
      badge.style.color = '#93c5fd';
      badge.style.border = '1px solid rgba(59, 130, 246, 0.4)';
      if (matchInfo) matchInfo.textContent = '';
      if (promptBox) promptBox.innerHTML = '<div style="font-size: 0.72rem; color: #93c5fd; padding: 4px 0;">กำลังสแกนและเปรียบเทียบข้อความบนหน้าเว็บ Dreamina...</div>';
      if (row) row.style.background = 'rgba(59, 130, 246, 0.08)';
    } else if (state === 'done' && item) {
      if (item.web_status === 'skipped') {
        badge.textContent = '⚪ ข้าม (ไม่พบในเครื่อง)';
        badge.style.background = 'rgba(255, 255, 255, 0.08)';
        badge.style.color = 'rgba(255, 255, 255, 0.5)';
        badge.style.border = '1px solid rgba(255, 255, 255, 0.12)';
        if (matchInfo) matchInfo.textContent = '';
        if (promptBox) promptBox.innerHTML = '';
        if (row) row.style.background = 'transparent';
      } else if (item.web_status === 'ready' || item.web_has_video) {
        badge.textContent = '🟢 พบคลิป (พร้อมโหลด)';
        badge.style.background = 'rgba(16, 185, 129, 0.2)';
        badge.style.color = '#34d399';
        badge.style.border = '1px solid rgba(16, 185, 129, 0.4)';
        if (matchInfo) {
          const scoreText = item.web_score ? `Score: ${item.web_score}` : '';
          const wordsText = item.web_matched_words ? `ตรงกัน ${item.web_matched_words} คำ` : '';
          const typeText = item.web_match_type ? `(${item.web_match_type})` : '';
          matchInfo.textContent = [scoreText, typeText, wordsText].filter(Boolean).join(' • ');
        }
        if (promptBox) {
          const snippetHtml = typeof escapeHtml === 'function' ? escapeHtml(item.web_snippet || '') : (item.web_snippet || '');
          promptBox.innerHTML = `
            <div style="padding: 6px 10px; background: rgba(16, 185, 129, 0.08); border-radius: 6px; border: 1px solid rgba(16, 185, 129, 0.25); font-size: 0.74rem;">
              <div style="color: #6ee7b7; font-weight: bold; margin-bottom: 2px;">🌐 Prompt ที่พบบนเว็บ (Dreamina):</div>
              <div style="color: rgba(255, 255, 255, 0.9); max-height: 72px; overflow-y: auto; white-space: pre-wrap; font-family: monospace; line-height: 1.35; font-size: 0.72rem; word-break: break-word;">${snippetHtml || '(ไม่พบข้อความบรรยายในการ์ด)'}</div>
            </div>
          `;
        }
        if (row) row.style.background = 'rgba(16, 185, 129, 0.06)';
      } else if (item.web_status === 'generating') {
        badge.textContent = '🟡 กำลังสร้างคลิป';
        badge.style.background = 'rgba(251, 191, 36, 0.2)';
        badge.style.color = '#fbbf24';
        badge.style.border = '1px solid rgba(251, 191, 36, 0.4)';
        if (matchInfo) matchInfo.textContent = '';
        if (promptBox && item.web_snippet) {
          const snippetHtml = typeof escapeHtml === 'function' ? escapeHtml(item.web_snippet) : item.web_snippet;
          promptBox.innerHTML = `
            <div style="padding: 6px 10px; background: rgba(251, 191, 36, 0.08); border-radius: 6px; border: 1px solid rgba(251, 191, 36, 0.25); font-size: 0.74rem;">
              <div style="color: #fbbf24; font-weight: bold; margin-bottom: 2px;">🌐 Prompt ที่พบบนเว็บ (กำลังสร้าง):</div>
              <div style="color: rgba(255, 255, 255, 0.9); max-height: 72px; overflow-y: auto; white-space: pre-wrap; font-family: monospace; line-height: 1.35; font-size: 0.72rem; word-break: break-word;">${snippetHtml}</div>
            </div>
          `;
        }
        if (row) row.style.background = 'rgba(251, 191, 36, 0.06)';
      } else if (item.web_status === 'offline') {
        badge.textContent = '⚪ Chrome Offline';
        badge.style.background = 'rgba(255, 255, 255, 0.08)';
        badge.style.color = 'rgba(255, 255, 255, 0.6)';
        badge.style.border = '1px solid rgba(255, 255, 255, 0.15)';
        if (matchInfo) matchInfo.textContent = '';
        if (promptBox) promptBox.innerHTML = '<div style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.5); padding: 4px 0;">(เบราว์เซอร์ยังไม่ได้เชื่อมต่อ)</div>';
        if (row) row.style.background = 'transparent';
      } else {
        badge.textContent = '🔴 ยังไม่พบคลิป';
        badge.style.background = 'rgba(239, 68, 68, 0.15)';
        badge.style.color = '#f87171';
        badge.style.border = '1px solid rgba(239, 68, 68, 0.3)';
        if (matchInfo) matchInfo.textContent = '';
        if (promptBox) {
          promptBox.innerHTML = `
            <div style="padding: 6px 10px; background: rgba(239, 68, 68, 0.08); border-radius: 6px; border: 1px solid rgba(239, 68, 68, 0.25); font-size: 0.74rem; color: #fca5a5;">
              ❌ ไม่พบข้อความที่ตรงกันบนหน้าเว็บ Dreamina (คะแนนไม่ถึงเกณฑ์)
            </div>
          `;
        }
        if (row) row.style.background = 'transparent';
      }
    } else if (state === 'error') {
      badge.textContent = '⚠️ เกิดข้อผิดพลาด';
      badge.style.background = 'rgba(239, 68, 68, 0.15)';
      badge.style.color = '#f87171';
      badge.style.border = '1px solid rgba(239, 68, 68, 0.3)';
      if (matchInfo) matchInfo.textContent = '';
      if (promptBox) promptBox.innerHTML = '<div style="font-size: 0.72rem; color: #f87171; padding: 4px 0;">เกิดข้อผิดพลาดในการตรวจสอบหน้าเว็บ</div>';
      if (row) row.style.background = 'transparent';
    }
  }

  function renderSeedanceSearchResults(items, mode = 'full') {
    const container = document.getElementById('seedanceSearchResultContainer');
    const countBadge = document.getElementById('seedanceSearchCountBadge');
    if (!container) return;

    // Filter to only items that actually exist in local disk
    const validItems = (items || []).filter(i => i && i.local_found !== false && (i.has_prompt || (i.subfolder_path && i.subfolder_path.length > 0)));

    if (!validItems || validItems.length === 0) {
      container.innerHTML = '';
      container.style.display = 'none';
      if (countBadge) countBadge.style.display = 'none';
      return;
    }

    const readyCount = validItems.filter(i => i.web_has_video || i.web_status === 'ready').length;
    updateSeedanceSearchHeaderBadge(validItems.length, readyCount, mode === 'local_ready');

    container.innerHTML = '';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '8px';

    const uniqueFolders = new Set(validItems.map(i => i.subfolder_name || i.name)).size;
    const hasSubItems = validItems.length > uniqueFolders && uniqueFolders > 0;
    const summaryLabel = hasSubItems
      ? `📋 รายการที่ค้นพบ (${uniqueFolders} โฟลเดอร์, ${validItems.length} รายการย่อย)`
      : `📋 รายการที่ค้นพบ (${validItems.length} รายการ)`;

    // Summary header bar
    const summaryBar = document.createElement('div');
    summaryBar.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 2px 4px;';
    summaryBar.innerHTML = `
      <span style="font-size: 0.82rem; font-weight: 600; color: rgba(255, 255, 255, 0.75);">
        ${summaryLabel}
      </span>
      <span id="seedanceWebReadyCountBadge" style="font-size: 0.76rem; padding: 2px 8px; border-radius: 12px; background: rgba(16, 185, 129, 0.2); color: #6ee7b7; font-weight: bold;">
        ${readyCount} พบคลิป
      </span>
    `;
    container.appendChild(summaryBar);

    // Responsive Table Wrapper
    const tableWrapper = document.createElement('div');
    tableWrapper.style.cssText = 'width: 100%; max-height: 520px; overflow-y: auto; overflow-x: auto; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(0, 0, 0, 0.2);';

    const table = document.createElement('table');
    table.style.cssText = 'width: 100%; border-collapse: collapse; text-align: left; font-size: 0.82rem;';

    // Table Header with: เลข / รายการ | สถานะและ Prompt บน local | สถานะและ Prompt บน seedance
    const thead = document.createElement('thead');
    thead.innerHTML = `
      <tr style="position: sticky; top: 0; z-index: 2; background: #141721; border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
        <th style="padding: 10px 12px; color: #8da6ff; font-weight: 600; width: 24%;">เลข / รายการ</th>
        <th style="padding: 10px 12px; color: #c4b5fd; font-weight: 600; width: 38%;">สถานะ & Prompt ในเครื่อง (Local)</th>
        <th style="padding: 10px 12px; color: #6ee7b7; font-weight: 600; width: 38%;">สถานะ & Prompt บนเว็บ (Seedance)</th>
      </tr>
    `;
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    validItems.forEach((item, idx) => {
      const row = document.createElement('tr');
      row.id = `seedance-row-${idx}`;
      row.style.cssText = 'border-bottom: 1px solid rgba(255, 255, 255, 0.05); transition: background 0.2s ease;';

      const numText = item.num !== null && item.num !== undefined ? `#${item.num}` : '#';
      const nameText = item.subfolder_name || item.name || '-';
      const totalPrompts = item.total_prompts || (item.prompt_files ? item.prompt_files.length : 1);
      const subIdx = item.sub_index || 1;
      const promptFileName = item.prompt_file || '';

      // Col 1: เลขลำดับ, โฟลเดอร์, และชื่อไฟล์ Prompt
      const tdNum = document.createElement('td');
      tdNum.style.cssText = 'padding: 8px 12px; vertical-align: top;';

      const queueBadgeHtml = `<span style="background: rgba(127, 92, 255, 0.22); border: 1px solid rgba(127, 92, 255, 0.45); color: #c4b5fd; font-weight: bold; font-size: 0.78rem; padding: 2px 7px; border-radius: 6px;">#${idx + 1}</span>`;
      const folderBadgeHtml = `<span style="color: #8da6ff; font-weight: 600; font-size: 0.84rem;">📁 โฟลเดอร์ <strong style="color: #fff;">${nameText}</strong></span>`;
      const promptFileHtml = promptFileName
        ? `<span style="background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); color: #38bdf8; font-weight: 600; font-size: 0.78rem; padding: 2px 7px; border-radius: 5px; font-family: monospace;" title="${promptFileName}">📝 ${promptFileName}</span>`
        : '';
      const subBadgeHtml = totalPrompts > 1
        ? `<span style="background: rgba(167, 139, 250, 0.15); border: 1px solid rgba(167, 139, 250, 0.35); color: #c4b5fd; font-weight: 600; font-size: 0.72rem; padding: 1px 6px; border-radius: 5px;" title="ไฟล์ย่อยที่ ${subIdx} จากทั้งหมด ${totalPrompts} ไฟล์">ช็อต ${subIdx}/${totalPrompts}</span>`
        : '';

      tdNum.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 6px;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            ${queueBadgeHtml}
            ${folderBadgeHtml}
          </div>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            ${promptFileHtml}
            ${subBadgeHtml}
          </div>
        </div>
      `;
      row.appendChild(tdNum);

      // Col 2: สถานะบน local พร้อม Prompt Box
      const tdLocal = document.createElement('td');
      tdLocal.style.cssText = 'padding: 8px 12px; vertical-align: top;';
      const isFound = item.local_found !== false && (item.has_prompt || (item.subfolder_path && item.subfolder_path.length > 0));
      let localStatusHtml = '';
      if (item.local_video_exists) {
        const sizeStr = item.local_video_size_mb ? ` • ${item.local_video_size_mb}MB` : '';
        localStatusHtml = `<span style="font-size: 0.76rem; color: #34d399; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); padding: 3px 8px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;" title="มีไฟล์วิดีโอบนเครื่องแล้ว: ${item.local_video_path || ''}">🟢 มี MP4${sizeStr}</span>`;
      } else if (isFound) {
        localStatusHtml = `<span style="font-size: 0.76rem; color: #38bdf8; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); padding: 3px 8px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">🟢 เจอ Prompt (รอ MP4)</span>`;
      } else {
        localStatusHtml = `<span style="font-size: 0.76rem; color: #f87171; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.35); padding: 3px 8px; border-radius: 6px; font-weight: bold; display: inline-flex; align-items: center; gap: 4px;">🔴 ไม่เจอ</span>`;
      }

      const promptSafe = typeof escapeHtml === 'function' ? escapeHtml(item.prompt_text || '') : (item.prompt_text || '');
      const localPromptBoxHtml = isFound
        ? `
          <div style="margin-top: 6px; padding: 6px 10px; background: rgba(0, 0, 0, 0.35); border-radius: 6px; border: 1px solid rgba(255, 255, 255, 0.08); font-size: 0.74rem;">
            <div style="color: #c4b5fd; font-weight: bold; margin-bottom: 2px; display: flex; justify-content: space-between; align-items: center;">
              <span>📄 Prompt ในเครื่อง (Local):</span>
              <span style="font-size: 0.68rem; color: rgba(255, 255, 255, 0.4);">${item.prompt_length || (item.prompt_text ? item.prompt_text.length : 0)} อักษร</span>
            </div>
            <div style="color: rgba(255, 255, 255, 0.85); max-height: 72px; overflow-y: auto; white-space: pre-wrap; font-family: monospace; line-height: 1.35; font-size: 0.72rem; word-break: break-word;">${promptSafe || '(ไม่มีข้อความในไฟล์)'}</div>
          </div>
        `
        : '';

      tdLocal.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 4px;">
          <div>${localStatusHtml}</div>
          ${localPromptBoxHtml}
        </div>
      `;
      row.appendChild(tdLocal);

      // Col 3: สถานะบน seedance พร้อม Web Prompt Box
      const tdWeb = document.createElement('td');
      tdWeb.style.cssText = 'padding: 8px 12px; vertical-align: top;';
      tdWeb.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span id="seedance-web-badge-${idx}" style="font-size: 0.74rem; padding: 2px 8px; border-radius: 6px; font-weight: bold; width: fit-content; display: inline-block;">...</span>
            <span id="seedance-web-match-info-${idx}" style="font-size: 0.7rem; color: rgba(255, 255, 255, 0.5);"></span>
          </div>
          <div id="seedance-web-prompt-box-${idx}" style="margin-top: 2px;"></div>
          <div id="seedance-item-dl-status-${idx}" style="font-size: 0.74rem; color: rgba(255, 255, 255, 0.5);"></div>
        </div>
      `;
      row.appendChild(tdWeb);

      tbody.appendChild(row);

      // Populate initial web state
      if (item.local_found === false) {
        updateSeedanceWebItemStatus(idx, 'done', { ...item, web_status: 'skipped' });
      } else if (mode === 'local_ready') {
        updateSeedanceWebItemStatus(idx, 'waiting');
      } else {
        updateSeedanceWebItemStatus(idx, 'done', item);
      }
    });

    table.appendChild(tbody);
    tableWrapper.appendChild(table);
    container.appendChild(tableWrapper);
  }
  window.renderSeedanceSearchResults = renderSeedanceSearchResults;

  let seedanceSearchActive = false;
  let seedanceSearchAbortController = null;
  let seedanceDownloadActive = false;

  async function stopSeedanceSearch() {
    writeConsoleLine('[Seedance Matcher] 🛑 ส่งคำสั่ง Force Stop การค้นหา...', 'warning', 'seedanceConsole');
    try {
      if (seedanceSearchAbortController) {
        seedanceSearchAbortController.abort();
      }
      await jsonFetch('/api/seedance/stop', { method: 'POST' });
      writeConsoleLine('[Seedance Matcher] 🛑 ส่งคำสั่ง Force Stop สำเร็จ', 'success', 'seedanceConsole');
    } catch (e) {
      console.warn('Force stop error:', e);
    } finally {
      seedanceSearchActive = false;
      const searchBtn = document.getElementById('btnSeedanceSearchPrompts');
      if (searchBtn) {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<span>🔍 ค้นหา</span>';
        searchBtn.style.background = 'rgba(58, 160, 255, 0.2)';
        searchBtn.style.borderColor = 'rgba(58, 160, 255, 0.4)';
        searchBtn.style.color = '#8da6ff';
        searchBtn.style.boxShadow = 'none';
        searchBtn.title = 'ค้นหา 2 ฝั่ง: ในเครื่องและบนเว็บ Dreamina';
      }
      const statusText = document.getElementById('seedanceSearchStatusText');
      if (statusText) {
        statusText.innerHTML = '<span style="color: #f87171; font-weight: bold;">🛑 ยกเลิกการค้นหาเรียบร้อยแล้ว (Force Stop)</span>';
      }
      if (typeof showToast === 'function') {
        showToast('ยกเลิกการค้นหาแล้ว (Force Stop)', 'warning');
      }
    }
  }
  window.stopSeedanceSearch = stopSeedanceSearch;

  async function searchSeedancePromptsByNumber() {
    const searchBtn = document.getElementById('btnSeedanceSearchPrompts');

    // If currently running, clicking it triggers Force Stop!
    if (seedanceSearchActive) {
      await stopSeedanceSearch();
      return;
    }

    const input = document.getElementById('seedanceSearchNumberInput');
    const fileInput = document.getElementById('seedanceSearchFileInput');
    const query = (input?.value || '').trim();
    const fileQuery = (fileInput?.value || '').trim();
    const statusText = document.getElementById('seedanceSearchStatusText');
    const mainFolder = document.getElementById('cfg_seedance_main_folder')?.value.trim() || localStorage.getItem('seedance_main_folder') || '';

    if (!query && !fileQuery) {
      if (statusText) statusText.innerHTML = '<span style="color: #fbbf24;">⚠️ กรุณาพิมพ์หมายเลขโฟลเดอร์ เช่น <code>1</code> หรือ <code>211</code></span>';
      return;
    }

    if (!mainFolder) {
      alert('กรุณาระบุหรือเลือกโฟลเดอร์หลักของ Seedance ก่อน');
      return;
    }

    seedanceSearchActive = true;
    seedanceSearchAbortController = new AbortController();

    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.innerHTML = '<span>🛑 Force Stop</span>';
      searchBtn.style.background = 'rgba(239, 68, 68, 0.25)';
      searchBtn.style.borderColor = 'rgba(239, 68, 68, 0.6)';
      searchBtn.style.color = '#f87171';
      searchBtn.style.boxShadow = '0 0 12px rgba(239, 68, 68, 0.35)';
      searchBtn.title = 'คลิกเพื่อหยุดการค้นหาทันที (Force Stop)';
    }

    // ==========================================
    // Phase 1: รวบรวมฝั่งซ้าย (ภายในเครื่อง Local Disk)
    // ==========================================
    if (statusText) {
      statusText.innerHTML = `<span style="color: #c4b5fd;">📂 [ขั้นตอน 1/2] กำลังรวบรวมข้อมูลโฟลเดอร์และ Prompt ภายในเครื่อง (ฝั่งซ้าย)...</span>`;
    }
    const searchDesc = [query ? `โฟลเดอร์ "${query}"` : 'ทุกโฟลเดอร์', fileQuery ? `ไฟล์ "${fileQuery}"` : ''].filter(Boolean).join(', ');
    writeConsoleLine(`[Seedance Matcher] 📂 [1/2] กำลังรวบรวมข้อมูล ${searchDesc} ภายในเครื่อง...`, 'system', 'seedanceConsole');

    try {
      const localRes = await jsonFetch('/api/seedance/search-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: query,
          prompt_files_str: fileQuery,
          image_mode: getSeedanceImageMode(),
          character_sheet_path: document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '',
          image_subfolder: document.getElementById('cfg_seedance_image_subfolder')?.value.trim() || 'images'
        }),
        signal: seedanceSearchAbortController.signal
      });

      if (!seedanceSearchActive) return;

      const rawLocalItems = (localRes.ok && localRes.items) ? localRes.items : [];
      seedanceSearchFoundItems = rawLocalItems.filter(i => i && i.local_found !== false && (i.has_prompt || (i.subfolder_path && i.subfolder_path.length > 0)));

      if (seedanceSearchFoundItems.length === 0) {
        seedanceSearchFoundItems = [];
        renderSeedanceSearchResults([]);
        writeConsoleLine(`[Seedance Matcher] ⚠️ ไม่พบโฟลเดอร์หมายเลข "${query}" ในเครื่อง`, 'warning', 'seedanceConsole');
        if (statusText) {
          statusText.innerHTML = `<span style="color: #f87171;">⚠️ ${localRes.detail || `ไม่พบโฟลเดอร์หมายเลข "${query}" ในโฟลเดอร์หลัก`}</span>`;
        }
        return;
      }

      // Render immediately on the left side!
      renderSeedanceSearchResults(seedanceSearchFoundItems, 'local_ready');

      writeConsoleLine(`[Seedance Matcher] ✅ [1/2] รวบรวมฝั่งซ้าย (ในเครื่อง) ครบแล้ว ${seedanceSearchFoundItems.length} รายการ`, 'success', 'seedanceConsole');

      // ==========================================
      // Phase 2: ค้นหาฝั่งขวา (บนเว็บ Dreamina Web)
      // ==========================================
      if (statusText) {
        statusText.innerHTML = `<span style="color: #6ee7b7;">🌐 [ขั้นตอน 2/2] รวบรวมในเครื่องครบ ${seedanceSearchFoundItems.length} รายการแล้ว! กำลังค้นหาและจับคู่คลิปบนเว็บ Dreamina...</span>`;
      }
      writeConsoleLine(`[Seedance Matcher] 🌐 [2/2] เริ่มค้นหาและจับคู่คลิปวิดีโอบนเว็บ Dreamina (Chrome 9222)...`, 'system', 'seedanceConsole');

      let browserConnected = true;
      let readyCount = 0;

      for (let i = 0; i < seedanceSearchFoundItems.length; i++) {
        if (!seedanceSearchActive) break;

        const currentItem = seedanceSearchFoundItems[i];
        if (currentItem.local_found === false) {
          updateSeedanceWebItemStatus(i, 'done', { ...currentItem, web_status: 'skipped' });
          continue;
        }

        updateSeedanceWebItemStatus(i, 'searching');

        try {
          const pairRes = await jsonFetch('/api/seedance/pair-single', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ item: currentItem }),
            signal: seedanceSearchAbortController.signal
          });

          if (!seedanceSearchActive) break;

          if (pairRes.ok && pairRes.item) {
            seedanceSearchFoundItems[i] = pairRes.item;
            browserConnected = pairRes.browser_connected;
            updateSeedanceWebItemStatus(i, 'done', pairRes.item);
            if (pairRes.item.web_has_video || pairRes.item.web_status === 'ready') {
              readyCount++;
            }
          }
        } catch (itemErr) {
          if (itemErr.name === 'AbortError' || !seedanceSearchActive) break;
          console.warn('Pair item error:', itemErr);
          updateSeedanceWebItemStatus(i, 'error');
        }

        const webReadyBadge = document.getElementById('seedanceWebReadyCountBadge');
        if (webReadyBadge) webReadyBadge.textContent = `${readyCount} พบคลิป`;
        updateSeedanceSearchHeaderBadge(seedanceSearchFoundItems.length, readyCount, i < seedanceSearchFoundItems.length - 1);
      }

      if (!seedanceSearchActive) return;

      const finalReadyCount = seedanceSearchFoundItems.filter(i => i.web_has_video || i.web_status === 'ready').length;
      const webReadyBadge = document.getElementById('seedanceWebReadyCountBadge');
      if (webReadyBadge) webReadyBadge.textContent = `${finalReadyCount} พบคลิป`;
      updateSeedanceSearchHeaderBadge(seedanceSearchFoundItems.length, finalReadyCount, false);

      writeConsoleLine(`[Seedance Matcher] 🎉 ค้นหาครบทั้ง 2 ฝั่งแล้ว: ในเครื่อง ${seedanceSearchFoundItems.length} รายการ, พบคลิปบน Dreamina ${finalReadyCount} รายการ`, 'success', 'seedanceConsole');

      if (statusText) {
        if (!browserConnected) {
          statusText.innerHTML = `<span style="color: #fbbf24; font-weight: bold;">⚠️ รวบรวมในเครื่องพบ ${seedanceSearchFoundItems.length} รายการ แต่ไม่ได้เปิดแท็บ Dreamina บน Chrome 9222</span> (กรุณาเปิดแท็บ Dreamina แล้วกดค้นหาใหม่)`;
        } else if (finalReadyCount > 0) {
          statusText.innerHTML = `<span style="color: #34d399; font-weight: bold;">✅ ค้นหาครบ 2 ฝั่งสำเร็จ! พบในเครื่อง ${seedanceSearchFoundItems.length} รายการ (พบคลิปบนเว็บแล้ว ${finalReadyCount} รายการ)</span> — กดปุ่ม <strong>"📥 ดาวน์โหลด"</strong> เพื่อบันทึกไฟล์ MP4`;
        } else {
          statusText.innerHTML = `<span style="color: #fbbf24; font-weight: bold;">⚠️ พบในเครื่อง ${seedanceSearchFoundItems.length} รายการ แต่ยังไม่พบคลิปวิดีโอสร้างเสร็จบน Dreamina</span> (กรุณาส่ง Prompt ไปสร้างก่อน หรือรอให้ประมวลผลเสร็จ)`;
        }
      }
    } catch (err) {
      if (err.name === 'AbortError' || !seedanceSearchActive) {
        writeConsoleLine('[Seedance Matcher] 🛑 ยกเลิกการค้นหาเรียบร้อยแล้ว', 'warning', 'seedanceConsole');
        if (statusText) {
          statusText.innerHTML = '<span style="color: #f87171; font-weight: bold;">🛑 ยกเลิกการค้นหาเรียบร้อยแล้ว (Force Stop)</span>';
        }
      } else {
        writeConsoleLine(`[Seedance Matcher Error] ${err.message}`, 'error', 'seedanceConsole');
        if (statusText) {
          statusText.innerHTML = `<span style="color: #f87171;">❌ เกิดข้อผิดพลาด: ${err.message}</span>`;
        }
      }
    } finally {
      seedanceSearchActive = false;
      seedanceSearchAbortController = null;
      if (searchBtn) {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<span>🔍 ค้นหา</span>';
        searchBtn.style.background = 'rgba(58, 160, 255, 0.2)';
        searchBtn.style.borderColor = 'rgba(58, 160, 255, 0.4)';
        searchBtn.style.color = '#8da6ff';
        searchBtn.style.boxShadow = 'none';
        searchBtn.title = 'ค้นหา 2 ฝั่ง: ในเครื่องและบนเว็บ Dreamina';
      }
    }
  }
  window.searchSeedancePromptsByNumber = searchSeedancePromptsByNumber;

  async function downloadSeedanceVideoFromSearch() {
    const dlBtn = document.getElementById('btnSeedanceDownloadVideo');
    const searchBtn = document.getElementById('btnSeedanceSearchPrompts');

    if (seedanceDownloadActive) {
      writeConsoleLine('[Seedance Downloader] 🛑 กำลังส่งคำสั่ง Force Stop การดาวน์โหลด...', 'warning', 'seedanceConsole');
      try {
        await jsonFetch('/api/seedance/stop', { method: 'POST' });
        writeConsoleLine('[Seedance Downloader] 🛑 ส่งคำสั่ง Force Stop สำเร็จ', 'success', 'seedanceConsole');
      } catch (e) {}
      seedanceDownloadActive = false;
      return;
    }

    const input = document.getElementById('seedanceSearchNumberInput');
    const fileInput = document.getElementById('seedanceSearchFileInput');
    const query = (input?.value || '').trim();
    const fileQuery = (fileInput?.value || '').trim();
    const statusText = document.getElementById('seedanceSearchStatusText');

    if (!seedanceSearchFoundItems || seedanceSearchFoundItems.length === 0) {
      if (query || fileQuery) {
        await searchSeedancePromptsByNumber();
        if (!seedanceSearchFoundItems || seedanceSearchFoundItems.length === 0) {
          return;
        }
      } else {
        alert('กรุณาพิมพ์หมายเลขโฟลเดอร์แล้วกด "🔍 ค้นหา" เพื่อตรวจจับคู่ก่อนดาวน์โหลด');
        return;
      }
    }

    const itemsToDownload = seedanceSearchFoundItems;
    const downloadableItems = itemsToDownload.filter(i => (i.web_has_video || i.web_status === 'ready' || i.web_video_src) && i.local_found !== false);

    if (downloadableItems.length === 0) {
      alert('ยังไม่พบคลิปวิดีโอบนเว็บ Dreamina สำหรับรายการที่เลือก กรุณารอสร้างเสร็จ หรือส่ง Prompt ไปสร้างก่อน');
      return;
    }

    const count = downloadableItems.length;
    const names = downloadableItems.map(i => i.subfolder_name).slice(0, 3).join(', ');
    const displayLabel = count === 1 ? downloadableItems[0].subfolder_name : `${count} รายการ (${names}${count > 3 ? '...' : ''})`;

    seedanceDownloadActive = true;

    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.innerHTML = '<span class="btn-text">🛑 Force Stop</span>';
      dlBtn.style.background = 'rgba(239, 68, 68, 0.25)';
      dlBtn.style.borderColor = 'rgba(239, 68, 68, 0.6)';
      dlBtn.style.color = '#f87171';
      dlBtn.style.boxShadow = '0 0 12px rgba(239, 68, 68, 0.35)';
      dlBtn.title = 'คลิกเพื่อหยุดการดาวน์โหลดทันที (Force Stop)';
    }
    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.innerHTML = '<span>🛑 Force Stop</span>';
      searchBtn.style.background = 'rgba(239, 68, 68, 0.25)';
      searchBtn.style.borderColor = 'rgba(239, 68, 68, 0.6)';
      searchBtn.style.color = '#f87171';
      searchBtn.title = 'คลิกเพื่อหยุดการทำงานทันที (Force Stop)';
    }

    if (statusText) {
      statusText.innerHTML = `<span style="color: #60a5fa;">🚀 กำลังบันทึกวิดีโอของ ${displayLabel} ลงในโฟลเดอร์ย่อยโดยตรง...</span>`;
    }
    writeConsoleLine(`[Seedance Downloader] 🚀 สั่งดาวน์โหลด ${displayLabel} จาก Dreamina และบันทึกไฟล์ MP4 ลงโฟลเดอร์...`, 'system', 'seedanceConsole');

    try {
      const res = await jsonFetch('/api/seedance/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: downloadableItems,
          save_to_subfolder: true
        })
      });

      if (!seedanceDownloadActive) return;

      if (res.ok) {
        writeConsoleLine(`[Seedance Downloader] ✅ ดาวน์โหลดเสร็จสิ้น ${res.success_count}/${res.total} รายการ`, 'success', 'seedanceConsole');
        if (res.results) {
          res.results.forEach((r, idx) => {
            const itemIdx = seedanceSearchFoundItems.findIndex(x => {
              if (r.prompt_file && x.prompt_file) {
                return x.prompt_file === r.prompt_file && ((x.num !== undefined && x.num === r.num) || x.subfolder_name === r.name);
              }
              if (r.sub_index && x.sub_index && ((x.num !== undefined && x.num === r.num) || x.subfolder_name === r.name)) {
                return x.sub_index === r.sub_index;
              }
              return (x.num !== undefined && x.num === r.num) || x.subfolder_name === r.name;
            });
            const targetIdx = itemIdx !== -1 ? itemIdx : idx;
            const el = document.getElementById(`seedance-item-dl-status-${targetIdx}`);
            if (el) {
              if (r.ok) {
                const savedBase = r.saved_file ? r.saved_file.split('/').pop() : 'mp4';
                el.innerHTML = `<span style="color: #34d399; font-weight: bold;">✅ บันทึกไฟล์สำเร็จ: <code>${savedBase}</code></span>`;
              } else {
                el.innerHTML = `<span style="color: #f87171; font-weight: bold;">⚠️ ${r.detail || 'ไม่สำเร็จ'}</span>`;
              }
            }
            if (itemIdx !== -1 && r.ok) {
              seedanceSearchFoundItems[itemIdx].local_video_exists = true;
              if (r.saved_file) {
                seedanceSearchFoundItems[itemIdx].local_video_path = r.saved_file;
                seedanceSearchFoundItems[itemIdx].local_video_name = r.saved_file.split('/').pop();
              }
              const row = document.getElementById(`seedance-row-${itemIdx}`);
              if (row && row.children && row.children[1]) {
                const tdLocal = row.children[1];
                tdLocal.innerHTML = `<span style="font-size: 0.76rem; color: #34d399; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.35); padding: 3px 8px; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;" title="มีไฟล์วิดีโอบนเครื่องแล้ว: ${r.saved_file || ''}">🟢 มี MP4</span>`;
              }
            }
            if (r.ok) {
              const savedStr = r.saved_file ? ` (ไฟล์: ${r.saved_file.split('/').pop()})` : '';
              const subStr = r.sub_index ? ` [${r.sub_index}]` : '';
              writeConsoleLine(`  - ✅ [${r.num || '-'}] ${r.name}${subStr}: ดาวน์โหลดสำเร็จ${savedStr}`, 'success', 'seedanceConsole');
            } else {
              const subStr = r.sub_index ? ` [${r.sub_index}]` : '';
              writeConsoleLine(`  - ⚠️ [${r.num || '-'}] ${r.name}${subStr}: ${r.detail || 'เกิดข้อผิดพลาด'}`, 'warning', 'seedanceConsole');
            }
          });
        }
        if (statusText) {
          statusText.innerHTML = `<span style="color: #34d399; font-weight: bold;">🎉 ดาวน์โหลดสำเร็จ ${res.success_count}/${res.total} รายการ!</span> บันทึกไฟล์ MP4 ลงในโฟลเดอร์ย่อยเรียบร้อยแล้ว`;
        }
      } else {
        writeConsoleLine(`[Seedance Downloader Error] ${res.detail || 'ไม่สามารถดาวน์โหลดได้'}`, 'error', 'seedanceConsole');
        if (statusText) {
          statusText.innerHTML = `<span style="color: #f87171;">❌ ดาวน์โหลดไม่สำเร็จ: ${res.detail || 'ไม่พบวิดีโอบน Dreamina'}</span>`;
        }
        alert(`ดาวน์โหลดไม่สำเร็จ: ${res.detail || 'ไม่พบวิดีโอบน Dreamina'}`);
      }
    } catch (err) {
      writeConsoleLine(`[Seedance Downloader Error] ${err.message}`, 'error', 'seedanceConsole');
      if (statusText) {
        statusText.innerHTML = `<span style="color: #f87171;">❌ เกิดข้อผิดพลาด: ${err.message}</span>`;
      }
      alert(`ดาวน์โหลดผิดพลาด: ${err.message}`);
    } finally {
      seedanceDownloadActive = false;
      if (dlBtn) {
        dlBtn.disabled = false;
        dlBtn.innerHTML = '<span class="btn-text">📥 ดาวน์โหลด</span><div class="custom-tooltip" id="tooltip_btnSeedanceDownloadVideo">ดาวน์โหลดวิดีโอบน Dreamina และบันทึกลงในโฟลเดอร์ของตัวมันเองโดยตรง</div>';
        dlBtn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
        dlBtn.style.borderColor = 'transparent';
        dlBtn.style.color = 'white';
        dlBtn.style.boxShadow = '0 4px 15px rgba(16, 185, 129, 0.3)';
        dlBtn.title = '';
      }
      if (searchBtn && !seedanceSearchActive) {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<span>🔍 ค้นหา</span>';
        searchBtn.style.background = 'rgba(58, 160, 255, 0.2)';
        searchBtn.style.borderColor = 'rgba(58, 160, 255, 0.4)';
        searchBtn.style.color = '#8da6ff';
        searchBtn.style.boxShadow = 'none';
        searchBtn.title = 'ค้นหาและจับคู่ Prompt ในเครื่องกับ Dreamina';
      }
    }
  }
  window.downloadSeedanceVideoFromSearch = downloadSeedanceVideoFromSearch;

  async function runSeedanceBatch(btnElement) {
    const selectedItems = seedanceBatchQueue.filter(p => p.checked !== false && p.has_prompt);
    if (selectedItems.length === 0) {
      alert('ไม่มีรายการ Prompt ที่พร้อมทำงาน กรุณากดสแกนโฟลเดอร์และเลือกอย่างน้อย 1 รายการ');
      return;
    }

    const isAuto = document.getElementById('chkSeedanceClickSubmit') ? document.getElementById('chkSeedanceClickSubmit').checked : true;

    // --- MODE 1: AUTO RUN MODE ---
    if (isAuto) {
      if (btnElement) {
        btnElement.disabled = true;
        btnElement.classList.add('loading');
        const textSpan = btnElement.querySelector('.btn-text');
        if (textSpan) textSpan.textContent = 'กำลังดำเนินการ Seedance อัตโนมัติ (และกด Generate)...';
      }

      const progressContainer = document.getElementById('seedanceProgressContainer');
      const progressBar = document.getElementById('seedanceProgressBar');
      const progressText = document.getElementById('seedanceProgressText');

      if (progressContainer) progressContainer.classList.remove('hidden');
      if (progressBar) progressBar.style.width = '0%';
      if (progressText) progressText.textContent = `0% (0/${selectedItems.length})`;

      const delayMin = parseFloat(document.getElementById('cfg_seedance_delay_min')?.value) || 5;
      const delayMax = parseFloat(document.getElementById('cfg_seedance_delay_max')?.value) || 15;
      const imageMode = getSeedanceImageMode();
      const characterSheetPath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
      const imageSubfolder = document.getElementById('cfg_seedance_image_subfolder')?.value.trim() || 'images';

      const clearMode = getSeedanceClearMode();
      const rawDur = document.getElementById('cfg_seedance_duration')?.value;
      const durationVal = (rawDur && rawDur !== 'auto') ? parseInt(rawDur, 10) : null;
      const modelVal = document.getElementById('cfg_seedance_model')?.value || null;
      const ratioVal = document.getElementById('cfg_seedance_aspect_ratio')?.value || null;
      const durText = durationVal ? `${durationVal}s` : '✨ Auto (ตามคลิป 5s/10s/15s)';
      writeConsoleLine(`🚀 [Auto Mode] เริ่มส่งคำสั่งรัน Seedance ${selectedItems.length} รายการ (Duration: ${durText}, Mode: ${imageMode}, Clear: ${clearMode}, โฟลเดอร์รูป: ${imageSubfolder}, กด Generate อัตโนมัติ)...`, 'system', 'seedanceConsole');

      try {
        const res = await jsonFetch('/api/seedance/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: selectedItems,
            model: modelVal,
            aspect_ratio: ratioVal,
            duration: durationVal,
            delay_min: delayMin,
            delay_max: delayMax,
            click_generate: true,
            image_mode: imageMode,
            character_sheet_path: characterSheetPath,
            image_subfolder: imageSubfolder,
            clear_mode: clearMode
          })
        });

        if (res.ok) {
          writeConsoleLine(`[Seedance] ${res.message || 'เริ่มการทำงานสำเร็จ'}`, 'success', 'seedanceConsole');

          let isDone = false;
          while (!isDone) {
            await new Promise(r => setTimeout(r, 1000));
            try {
              const prog = await jsonFetch('/api/seedance/progress');
              if (prog) {
                if (progressBar && prog.percent !== undefined) {
                  progressBar.style.width = `${prog.percent}%`;
                }
                if (progressText && prog.total) {
                  progressText.textContent = `${prog.percent || 0}% (${prog.current || 0}/${prog.total})`;
                }
                if (prog.status === 'completed' || prog.status === 'completed_with_errors' || prog.status === 'error') {
                  isDone = true;
                  writeConsoleLine(`[Seedance] ${prog.message || 'เสร็จสิ้น'}`, prog.status === 'completed' ? 'success' : 'warning', 'seedanceConsole');
                }
              }
            } catch (pollErr) {
              console.error('Seedance progress poll error:', pollErr);
            }
          }
        } else {
          writeConsoleLine(`[Seedance Error] ${res.detail || res.message}`, 'error', 'seedanceConsole');
          alert(`Seedance Error: ${res.detail || res.message}`);
        }
      } catch (err) {
        writeConsoleLine(`[Seedance Error] ${err.message}`, 'error', 'seedanceConsole');
      } finally {
        if (btnElement) {
          btnElement.disabled = false;
          btnElement.classList.remove('loading');
        }
        updateSeedanceRunButtonUI();
      }
      return;
    }

    // --- MODE 2: STEP-BY-STEP (MANUAL CONFIRM) MODE ---
    if (seedanceStepIndex >= selectedItems.length - 1) {
      seedanceStepIndex = -1;
    }

    seedanceStepIndex++;
    const currentItem = selectedItems[seedanceStepIndex];
    const stepNum = seedanceStepIndex + 1;
    const total = selectedItems.length;

    const progressContainer = document.getElementById('seedanceProgressContainer');
    const progressBar = document.getElementById('seedanceProgressBar');
    const progressText = document.getElementById('seedanceProgressText');

    if (progressContainer) progressContainer.classList.remove('hidden');
    const pct = Math.round((stepNum / total) * 100);
    if (progressBar) progressBar.style.width = `${pct}%`;
    if (progressText) progressText.textContent = `${pct}% (${stepNum}/${total}) — โฟลเดอร์: ${currentItem.subfolder_name}`;

    if (btnElement) {
      btnElement.disabled = true;
      const textSpan = btnElement.querySelector('.btn-text');
      if (textSpan) textSpan.textContent = `⏳ กำลังวาง Prompt และกด Generate #${stepNum}...`;
    }

    const imageMode = getSeedanceImageMode();
    const clearMode = getSeedanceClearMode();
    let stepImgs = null;
    let stepClearImg = false;
    if (clearMode === 'both' || clearMode === 'image') {
      if (imageMode === 'subfolder') {
        const stepImgPaths = (currentItem.image_paths && currentItem.image_paths.length > 0) ? currentItem.image_paths : (currentItem.subfolder_image_paths || []);
        if (stepImgPaths.length > 0) {
          stepImgs = stepImgPaths;
        } else if (currentItem.image_path) {
          stepImgs = [currentItem.image_path];
        } else {
          stepClearImg = true;
        }
      } else if (imageMode === 'character_sheet') {
        const charSheetPath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
        if (charSheetPath) {
          stepImgs = [charSheetPath];
        } else {
          stepClearImg = true;
        }
      } else {
        stepClearImg = true;
      }
    } else {
      // clearMode === 'prompt' -> do not clear image, only attach if present
      if (imageMode === 'subfolder') {
        const stepImgPaths = (currentItem.image_paths && currentItem.image_paths.length > 0) ? currentItem.image_paths : (currentItem.subfolder_image_paths || []);
        if (stepImgPaths.length > 0) {
          stepImgs = stepImgPaths;
        } else if (currentItem.image_path) {
          stepImgs = [currentItem.image_path];
        }
      } else if (imageMode === 'character_sheet') {
        const charSheetPath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
        if (charSheetPath) stepImgs = [charSheetPath];
      }
    }

    const stepPrompt = currentItem.prompt_text || '';
    const imgDesc = stepImgs && stepImgs.length > 0 ? `, รูป: ${stepImgs.map(p => p.split('/').pop()).join(', ')}` : (stepClearImg ? ', ล้างรูป' : '');
    const clearLabel = clearMode === 'both' ? 'ล้างทั้งคู่หลังส่ง' : (clearMode === 'prompt' ? 'ล้าง Prompt หลังส่ง' : 'ล้างรูปหลังส่ง');
    const modelVal = document.getElementById('cfg_seedance_model')?.value || null;
    const ratioVal = document.getElementById('cfg_seedance_aspect_ratio')?.value || null;
    const rawDur = document.getElementById('cfg_seedance_duration')?.value;
    const stepDuration = (rawDur && rawDur !== 'auto') ? parseInt(rawDur, 10) : (currentItem.duration || detectSeedancePromptDuration(currentItem) || 15);

    writeConsoleLine(`[Seedance Step ${stepNum}/${total}] ✍️ กำลังวางข้อมูล (⏱️ ${stepDuration}s) และกด Generate สำหรับ "${currentItem.subfolder_name}" (${stepPrompt.length} chars${imgDesc}, ${clearLabel})...`, 'info', 'seedanceConsole');

    try {
      const res = await jsonFetch('/api/seedance/apply-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelVal,
          aspect_ratio: ratioVal,
          duration: stepDuration,
          prompt_text: stepPrompt,
          image_path: (stepImgs && stepImgs.length > 0) ? stepImgs[0] : null,
          image_paths: stepImgs,
          clear_image: stepClearImg,
          clear_mode: clearMode,
          click_generate: true
        })
      });

      if (res && res.ok) {
        writeConsoleLine(`[Seedance Step ${stepNum}/${total}] ✅ วางข้อมูลและกด Generate สำหรับ "${currentItem.subfolder_name}" เรียบร้อยแล้ว!`, 'success', 'seedanceConsole');
        if (typeof showToast === 'function') {
          showToast(`วางข้อมูลและกด Generate #${stepNum}/${total} สำเร็จ!`, 'success');
        }
      } else {
        const errMsg = res?.detail || res?.message || 'ไม่สามารถวางข้อมูลหรือกด Generate ได้';
        writeConsoleLine(`[Seedance Step Error] ❌ ${errMsg}`, 'error', 'seedanceConsole');
        if (typeof showToast === 'function') showToast(`Error: ${errMsg}`, 'error');
      }
    } catch (err) {
      writeConsoleLine(`[Seedance Step Error] ❌ ${err.message}`, 'error', 'seedanceConsole');
      if (typeof showToast === 'function') showToast(`Error: ${err.message}`, 'error');
    } finally {
      if (btnElement) {
        btnElement.disabled = false;
      }
      updateSeedanceRunButtonUI();
      renderSeedanceQueue();
    }
  }
  window.runSeedanceBatch = runSeedanceBatch;

  async function stopSeedanceBatch() {
    const isAuto = document.getElementById('chkSeedanceClickSubmit') ? document.getElementById('chkSeedanceClickSubmit').checked : true;
    if (isAuto) {
      writeConsoleLine('🛑 กำลังส่งคำสั่ง Force Stop ไปยัง Seedance...', 'warning', 'seedanceConsole');
      try {
        const res = await jsonFetch('/api/seedance/stop', { method: 'POST' });
        if (res.ok) {
          writeConsoleLine('🛑 ส่งคำสั่ง Force Stop สำเร็จ', 'success', 'seedanceConsole');
        }
      } catch (e) {
        writeConsoleLine(`เกิดข้อผิดพลาดในการหยุด: ${e.message}`, 'error', 'seedanceConsole');
      }
    } else {
      seedanceStepIndex = -1;
      updateSeedanceRunButtonUI();
      renderSeedanceQueue();
      const progressContainer = document.getElementById('seedanceProgressContainer');
      if (progressContainer) progressContainer.classList.add('hidden');
      writeConsoleLine('🔄 รีเซ็ตลำดับคิว Step-by-Step เรียบร้อยแล้ว (จะเริ่มจาก Prompt แรกใหม่)', 'info', 'seedanceConsole');
      if (typeof showToast === 'function') showToast('รีเซ็ตลำดับคิวเรียบร้อยแล้ว', 'info');
    }
  }
  window.stopSeedanceBatch = stopSeedanceBatch;

  async function checkSeedanceErrors() {
    writeConsoleLine('🔍 กำลังตรวจสอบข้อผิดพลาดในการสร้างวิดีโอบน CapCut Dreamina (9222)...', 'system', 'seedanceConsole');

    const checkBtn = document.getElementById('btnCheckSeedanceErrors');
    if (checkBtn) {
      checkBtn.disabled = true;
    }

    Swal.fire({
      title: 'กำลังตรวจสอบข้อผิดพลาด...',
      background: 'rgba(18, 22, 45, 0.98)',
      color: '#ffffff',
      customClass: {
        popup: 'swal2-seedance-popup'
      },
      html: `
        <div style="text-align: center; color: #cbd5e1; font-size: 0.92rem; padding: 10px 0;">
          <div style="font-weight: bold; color: #facc15; margin-bottom: 8px;">กำลังสแกนอ่านประวัติบน CapCut Dreamina (9222)</div>
          <div style="font-size: 0.82rem; color: #94a3b8; line-height: 1.5;">
            ระบบกำลังตรวจสอบการสร้างวิดีโอทั้งหมด เพื่อค้นหารายการที่ติด Error<br/>
            เช่น <strong>"วิดีโอนี้อาจมีเนื้อหาของบุคคลที่สาม"</strong> หรือข้อผิดพลาดอื่นๆ
          </div>
        </div>
      `,
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });

    try {
      const mainFolder = document.getElementById('cfg_seedance_main_folder')?.value?.trim() || '';
      const subfoldersStr = document.getElementById('cfg_seedance_subfolders')?.value?.trim() || '';

      const res = await jsonFetch('/api/seedance/check-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: subfoldersStr
        })
      });

      if (!res || !res.ok) {
        const errMsg = res?.detail || 'ไม่สามารถตรวจสอบข้อผิดพลาดบน Dreamina ได้';
        writeConsoleLine(`[Seedance Inspector Error] ${errMsg}`, 'error', 'seedanceConsole');
        Swal.fire({
          icon: 'error',
          title: 'ตรวจสอบไม่สำเร็จ',
          text: errMsg,
          background: 'rgba(18, 22, 45, 0.98)',
          color: '#ffffff',
          confirmButtonColor: '#7f5cff',
          customClass: {
            popup: 'swal2-seedance-popup',
            confirmButton: 'swal2-seedance-confirm-btn'
          },
          buttonsStyling: false
        });
        return;
      }

      writeConsoleLine(`[Seedance Inspector] สแกนพบ ${res.total_scanned} รายการ | ติด Error ${res.total_errors} รายการ (บุคคลที่สาม: ${res.third_party_count}, อื่นๆ: ${res.other_errors_count})`, res.total_errors > 0 ? 'warning' : 'success', 'seedanceConsole');

      if (res.total_errors === 0) {
        Swal.fire({
          icon: 'success',
          title: '🎉 ไม่พบข้อผิดพลาด!',
          background: 'rgba(18, 22, 45, 0.98)',
          color: '#ffffff',
          confirmButtonColor: '#10b981',
          customClass: {
            popup: 'swal2-seedance-popup',
            confirmButton: 'swal2-seedance-confirm-btn'
          },
          buttonsStyling: false,
          html: `
            <div style="font-size: 0.95rem; line-height: 1.6; color: #cbd5e1; text-align: center;">
              ตรวจสอบงานทั้งหมด <strong>${res.total_scanned || 0}</strong> รายการบน Dreamina แล้ว<br/>
              <span style="color: #34d399; font-weight: 500;">ทุกวิดีโอสมบูรณ์หรือกำลังประมวลผล ไม่มีรายการใดติดข้อผิดพลาด</span>
            </div>
          `
        });
        return;
      }

      // Build Error Modal HTML with dark theme glassmorphism
      const errorListHtml = (res.errors || []).map(err => {
        const isThirdParty = err.is_third_party;
        const borderColor = isThirdParty ? 'rgba(239, 68, 68, 0.45)' : 'rgba(234, 179, 8, 0.45)';
        const bgBadge = isThirdParty ? 'background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.4);' : 'background: rgba(234, 179, 8, 0.2); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.4);';
        const numBadge = err.num ? `#${err.num}` : (err.subfolder_name || 'งาน');
        const displayPrompt = err.full_prompt || err.prompt_snippet || '';

        return `
          <div style="background: rgba(0, 0, 0, 0.4); border: 1px solid ${borderColor}; border-radius: 10px; padding: 10px 12px; text-align: left;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; flex-wrap: wrap; gap: 6px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 0.82rem; font-weight: bold; padding: 2px 10px; border-radius: 12px; background: rgba(127, 92, 255, 0.25); border: 1px solid rgba(127, 92, 255, 0.45); color: #c4b5fd;">${numBadge}</span>
                <span style="font-size: 0.85rem; font-weight: 600; padding: 2px 8px; border-radius: 6px; ${bgBadge}">${escapeHtml(err.reason || 'ข้อผิดพลาด')}</span>
              </div>
              ${err.subfolder_name && err.subfolder_name !== String(err.num) ? `<span style="font-size: 0.78rem; color: #8da6ff; font-weight: 500;">📁 ${escapeHtml(err.subfolder_name)}</span>` : ''}
            </div>
            ${displayPrompt ? `
              <div style="font-size: 0.8rem; color: #cbd5e1; line-height: 1.45; background: rgba(0,0,0,0.55); border: 1px solid rgba(255,255,255,0.08); padding: 8px 10px; border-radius: 6px; word-break: break-word; max-height: 80px; overflow-y: auto;">
                ${escapeHtml(displayPrompt)}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      const failedNumsStr = res.failed_numbers_str || '';
      const aiCommandText = failedNumsStr
        ? `โฟลเดอร์ ${failedNumsStr} ติดเงื่อนไขบุคคลที่สาม ช่วยแก้ไขให้หน่อย`
        : `รายการที่สร้างติดเงื่อนไขบุคคลที่สาม ช่วยแก้ไขให้หน่อย`;

      const modalHtml = `
        <div style="display: flex; flex-direction: column; gap: 12px; font-family: inherit; color: #ffffff;">
          <!-- Summary Header Badges -->
          <div style="display: flex; gap: 10px; flex-wrap: wrap;">
            ${res.third_party_count > 0 ? `
              <div style="flex: 1; min-width: 200px; background: rgba(239, 68, 68, 0.16); border: 1px solid rgba(239, 68, 68, 0.45); border-radius: 10px; padding: 10px 12px; text-align: left;">
                <div style="font-weight: bold; color: #fca5a5; font-size: 0.92rem; display: flex; align-items: center; gap: 6px;">
                  <span>🚫 บุคคลที่สาม:</span> <span>${res.third_party_count} รายการ</span>
                </div>
                <div style="font-size: 0.8rem; color: #fecaca; margin-top: 3px;">
                  วิดีโอนี้อาจมีเนื้อหาของบุคคลที่สาม
                </div>
              </div>
            ` : ''}
            ${res.other_errors_count > 0 ? `
              <div style="flex: 1; min-width: 200px; background: rgba(234, 179, 8, 0.16); border: 1px solid rgba(234, 179, 8, 0.45); border-radius: 10px; padding: 10px 12px; text-align: left;">
                <div style="font-weight: bold; color: #fde047; font-size: 0.92rem; display: flex; align-items: center; gap: 6px;">
                  <span>⚠️ ข้อผิดพลาดอื่นๆ:</span> <span>${res.other_errors_count} รายการ</span>
                </div>
                <div style="font-size: 0.8rem; color: #fef08a; margin-top: 3px;">
                  การสร้างวิดีโอล้มเหลว
                </div>
              </div>
            ` : ''}
          </div>

          <!-- AI Prompt Box (One-Click Copy) -->
          <div style="background: rgba(30, 27, 75, 0.5); border: 1px solid rgba(139, 92, 246, 0.4); border-radius: 12px; padding: 12px 14px; text-align: left;">
            <div style="margin-bottom: 8px;">
              <div style="font-size: 0.88rem; font-weight: 700; color: #c4b5fd; display: flex; align-items: center; gap: 6px;">
                <span>🤖 ข้อความคำสั่งสำหรับส่งให้ AI ช่วยแก้ไข</span>
              </div>
            </div>

            <!-- Copy AI Prompt Button -->
            <button id="btnCopyAiPrompt" type="button" style="width: 100%; padding: 11px 16px; font-size: 0.92rem; font-weight: 700; border-radius: 10px; background: linear-gradient(135deg, #7f5cff, #4338ca); color: #fff; border: 1px solid rgba(167, 139, 250, 0.5); box-shadow: 0 4px 15px rgba(127, 92, 255, 0.35); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.2s ease;">
              <span>🤖 📋 คัดลอก: "${escapeHtml(aiCommandText)}"</span>
            </button>
          </div>

          ${failedNumsStr ? `
            <!-- Action Quick Bar (Failed Numbers) -->
            <div style="background: rgba(0, 0, 0, 0.4); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
              <div style="font-size: 0.85rem; color: #cbd5e1; text-align: left;">
                <strong style="color: #fff;">เลขรายการที่ติดปัญหา:</strong>
                <code style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.35); padding: 2px 8px; border-radius: 4px; color: #fca5a5; font-weight: bold; margin-left: 4px;">${failedNumsStr}</code>
              </div>
              <div style="display: flex; gap: 6px;">
                <button id="btnCopyFailedNums" type="button" class="secondary" style="padding: 6px 12px; font-size: 0.8rem; border-radius: 6px; cursor: pointer; white-space: nowrap; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18); color: #fff;">📋 คัดลอกเลข</button>
              </div>
            </div>
          ` : ''}

          <!-- Scrollable Errors List -->
          <div style="max-height: 280px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding-right: 4px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 10px;">
            ${errorListHtml}
          </div>
        </div>
      `;

      Swal.fire({
        title: `⚠️ พบข้อผิดพลาด ${res.total_errors} รายการ`,
        html: modalHtml,
        width: 720,
        background: 'rgba(18, 22, 45, 0.98)',
        color: '#ffffff',
        customClass: {
          popup: 'swal2-seedance-popup',
          confirmButton: 'swal2-seedance-confirm-btn'
        },
        buttonsStyling: false,
        confirmButtonText: 'ปิดหน้าต่าง',
        didOpen: () => {
          // Copy AI Prompt handler
          const copyAiBtn = document.getElementById('btnCopyAiPrompt');
          if (copyAiBtn) {
            copyAiBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(aiCommandText).then(() => {
                if (typeof showToast === 'function') {
                  showToast('คัดลอกข้อความสั่ง AI สำเร็จแล้ว!', 'success');
                }
                copyAiBtn.innerHTML = '<span>✅ คัดลอกคำสั่ง AI สำเร็จแล้ว!</span>';
                copyAiBtn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
                setTimeout(() => {
                  copyAiBtn.innerHTML = `<span>🤖 📋 คัดลอก: "${escapeHtml(aiCommandText)}"</span>`;
                  copyAiBtn.style.background = 'linear-gradient(135deg, #7f5cff, #4338ca)';
                }, 2500);
              }).catch(() => {
                alert(aiCommandText);
              });
            });
          }

          // Copy Failed Numbers handler
          const copyBtn = document.getElementById('btnCopyFailedNums');
          if (copyBtn && failedNumsStr) {
            copyBtn.addEventListener('click', () => {
              navigator.clipboard.writeText(failedNumsStr).then(() => {
                if (typeof showToast === 'function') {
                  showToast(`คัดลอกเลข ${failedNumsStr} เรียบร้อยแล้ว`, 'success');
                }
                copyBtn.textContent = '✅ คัดลอกแล้ว!';
                setTimeout(() => { copyBtn.textContent = '📋 คัดลอกเลข'; }, 2000);
              }).catch(() => {
                alert(`เลขรายการ: ${failedNumsStr}`);
              });
            });
          }
        }
      });

    } catch (e) {
      writeConsoleLine(`[Seedance Inspector Error] ${e.message}`, 'error', 'seedanceConsole');
      Swal.fire({
        icon: 'error',
        title: 'เกิดข้อผิดพลาด',
        text: e.message,
        background: 'rgba(18, 22, 45, 0.98)',
        color: '#ffffff',
        confirmButtonColor: '#7f5cff',
        customClass: {
          popup: 'swal2-seedance-popup',
          confirmButton: 'swal2-seedance-confirm-btn'
        },
        buttonsStyling: false
      });
    } finally {
      if (checkBtn) {
        checkBtn.disabled = false;
      }
    }
  }
  window.checkSeedanceErrors = checkSeedanceErrors;

  window.handleBrowseSeedanceFolder = async function() {
  try {
    const res = await jsonFetch('/api/batch-uploader/browse-folder', { method: 'POST' });
    if (res && res.path) {
      const input = document.getElementById('cfg_seedance_main_folder');
      if (input) {
        input.value = res.path;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_main_folder', res.path);
      writeConsoleLine(`📂 เลือกโฟลเดอร์: ${res.path}`, 'success', 'seedanceConsole');
      if (typeof updateTooltips === 'function') updateTooltips();
    }
  } catch (err) {
    console.error('Browse Seedance folder error:', err);
    writeConsoleLine(`Browse error: ${err.message}`, 'error', 'seedanceConsole');
  }
};

window.handlePasteSeedanceFolder = async function() {
  try {
    const text = await navigator.clipboard.readText();
    if (text && text.trim()) {
      const cleanPath = text.trim();
      const input = document.getElementById('cfg_seedance_main_folder');
      if (input) {
        input.value = cleanPath;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_main_folder', cleanPath);
      writeConsoleLine(`📋 วาง Path จาก Clipboard สำเร็จ: ${cleanPath}`, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') showToast('วาง Path โฟลเดอร์สำเร็จ!', 'success');
      if (typeof updateTooltips === 'function') updateTooltips();
    } else {
      alert('ไม่พบข้อความใน Clipboard (ใน Finder ให้เลือกโฟลเดอร์แล้วกด Cmd+Option+C เพื่อคัดลอก Path)');
    }
  } catch (clipErr) {
    const promptPath = prompt('วาง Path โฟลเดอร์เป้าหมาย:', document.getElementById('cfg_seedance_main_folder')?.value || '');
    if (promptPath && promptPath.trim()) {
      const input = document.getElementById('cfg_seedance_main_folder');
      if (input) {
        input.value = promptPath.trim();
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_main_folder', promptPath.trim());
      if (typeof showToast === 'function') showToast('บันทึก Path สำเร็จ!', 'success');
      if (typeof updateTooltips === 'function') updateTooltips();
    }
  }
};

window.handleBrowseSeedanceCharSheet = async function() {
  try {
    const res = await jsonFetch('/api/seedance/browse-file', { method: 'POST' });
    if (res && res.path) {
      const input = document.getElementById('cfg_seedance_character_sheet');
      if (input) {
        input.value = res.path;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_character_sheet', res.path);
      writeConsoleLine(`🖼️ เลือกภาพ Character Sheet: ${res.path}`, 'success', 'seedanceConsole');
      renderSeedanceQueue();
    }
  } catch (err) {
    console.error('Browse Seedance Character Sheet error:', err);
    writeConsoleLine(`Browse error: ${err.message}`, 'error', 'seedanceConsole');
  }
};

window.handlePasteSeedanceCharSheet = async function() {
  try {
    const text = await navigator.clipboard.readText();
    if (text && text.trim()) {
      const cleanPath = text.trim();
      const input = document.getElementById('cfg_seedance_character_sheet');
      if (input) {
        input.value = cleanPath;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_character_sheet', cleanPath);
      writeConsoleLine(`📋 วาง Path รูปภาพจาก Clipboard สำเร็จ: ${cleanPath}`, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') showToast('วาง Path รูปภาพสำเร็จ!', 'success');
      renderSeedanceQueue();
    } else {
      alert('ไม่พบข้อความใน Clipboard (ใน Finder ให้เลือกไฟล์รูปภาพแล้วกด Cmd+Option+C เพื่อคัดลอก Path)');
    }
  } catch (clipErr) {
    const promptPath = prompt('วาง Path รูปภาพ Character Sheet:', document.getElementById('cfg_seedance_character_sheet')?.value || '');
    if (promptPath && promptPath.trim()) {
      const input = document.getElementById('cfg_seedance_character_sheet');
      if (input) {
        input.value = promptPath.trim();
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
      }
      localStorage.setItem('seedance_character_sheet', promptPath.trim());
      if (typeof showToast === 'function') showToast('บันทึก Path รูปภาพสำเร็จ!', 'success');
      renderSeedanceQueue();
    }
  }
};

let seedanceDownloadEnhancerActive = false;

function updateSeedanceDownloadEnhancerUI(active) {
  seedanceDownloadEnhancerActive = !!active;
  const toggleBtn = document.getElementById('btnSeedanceToggleDownloadEnhancer');
  const badge = document.getElementById('seedanceDownloadEnhancerBadge');
  const text = document.getElementById('seedanceDownloadEnhancerText');
  const icon = document.getElementById('seedanceDownloadEnhancerIcon');
  const debugBtn = document.getElementById('btnSeedanceDebugDownloadEnhancer');

  if (toggleBtn) {
    if (seedanceDownloadEnhancerActive) {
      toggleBtn.style.background = 'rgba(16, 185, 129, 0.2)';
      toggleBtn.style.borderColor = 'rgba(16, 185, 129, 0.6)';
      toggleBtn.style.color = '#34d399';
      toggleBtn.style.boxShadow = '0 0 15px rgba(16, 185, 129, 0.25)';
    } else {
      toggleBtn.style.background = 'rgba(58, 160, 255, 0.12)';
      toggleBtn.style.borderColor = 'rgba(58, 160, 255, 0.35)';
      toggleBtn.style.color = '#8da6ff';
      toggleBtn.style.boxShadow = 'none';
    }
  }

  if (badge) {
    if (seedanceDownloadEnhancerActive) {
      badge.textContent = 'ON (3x)';
      badge.style.background = 'rgba(16, 185, 129, 0.3)';
      badge.style.color = '#a7f3d0';
    } else {
      badge.textContent = 'OFF';
      badge.style.background = 'rgba(255, 255, 255, 0.1)';
      badge.style.color = 'rgba(255, 255, 255, 0.7)';
    }
  }

  if (text) {
    text.textContent = seedanceDownloadEnhancerActive
      ? 'กำลังแสดงปุ่ม Download ตลอดเวลา (ขยาย 3 เท่า)'
      : 'แสดงปุ่ม Download ตลอดเวลา (ขยาย 3 เท่า)';
  }

  if (icon) {
    icon.textContent = seedanceDownloadEnhancerActive ? '🟢' : '📥';
  }

  if (debugBtn) {
    if (seedanceDownloadEnhancerActive) {
      debugBtn.style.background = 'rgba(16, 185, 129, 0.2)';
      debugBtn.style.borderColor = 'rgba(16, 185, 129, 0.5)';
      debugBtn.style.color = '#34d399';
      debugBtn.innerHTML = '<span>🟢 Download 3x (ON)</span>';
    } else {
      debugBtn.style.background = 'rgba(58, 160, 255, 0.15)';
      debugBtn.style.borderColor = 'rgba(58, 160, 255, 0.35)';
      debugBtn.style.color = '#8da6ff';
      debugBtn.innerHTML = '<span>📥 ปุ่ม Download 3x</span>';
    }
  }
}

async function toggleSeedanceDownloadEnhancer(targetBtn = null) {
  const nextState = !seedanceDownloadEnhancerActive;
  const actionText = nextState ? 'เปิด' : 'ปิด';
  writeConsoleLine(`[Seedance] ⏳ กำลังส่งคำสั่ง ${actionText} ขยายปุ่ม Download 3 เท่า บน Dreamina...`, 'system', 'seedanceConsole');
  
  if (targetBtn) {
    targetBtn.disabled = true;
  }

  try {
    const res = await jsonFetch('/api/seedance/toggle-download-enhancer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: nextState })
    });

    if (res && res.ok) {
      updateSeedanceDownloadEnhancerUI(res.enabled);
      const msg = res.enabled
        ? `[Seedance] 📥 เปิดใช้งาน: ปุ่ม Download บน Dreamina แสดงตลอดเวลา และขยายใหญ่ 3 เท่า (พบ ${res.count || 0} จุด)`
        : `[Seedance] ℹ️ ปิดการแสดงผลปุ่ม Download ขยาย 3 เท่า เรียบร้อยแล้ว`;
      writeConsoleLine(msg, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') {
        showToast(res.enabled ? 'เปิดแสดงปุ่ม Download ตลอดเวลา (ขยาย 3x) สำเร็จ' : 'ปิดแสดงปุ่ม Download สำเร็จ', 'success');
      }
    } else {
      const err = res?.detail || res?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ Dreamina';
      writeConsoleLine(`[Seedance Error] ❌ ${err}`, 'error', 'seedanceConsole');
      if (typeof showToast === 'function') {
        showToast(`เกิดข้อผิดพลาด: ${err}`, 'error');
      }
    }
  } catch (ex) {
    writeConsoleLine(`[Seedance Error] ❌ ${ex.message}`, 'error', 'seedanceConsole');
    if (typeof showToast === 'function') {
      showToast(`เกิดข้อผิดพลาด: ${ex.message}`, 'error');
    }
  } finally {
    if (targetBtn) {
      targetBtn.disabled = false;
    }
  }
}

async function executeSeedanceDebugStep(stepName, btnEl = null, customOptions = {}) {
  const originalHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<span>⏳...</span>';
  }

  const model = document.getElementById('cfg_seedance_model')?.value || 'fast';
  const aspectRatio = document.getElementById('cfg_seedance_aspect_ratio')?.value || '9:16';
  const rawDur = document.getElementById('cfg_seedance_duration')?.value;
  const duration = (rawDur && rawDur !== 'auto') ? parseInt(rawDur, 10) : 15;

  let promptText = document.getElementById('seedanceDebugPromptInput')?.value?.trim();
  if (!promptText && seedanceBatchQueue.length > 0) {
    const idx = (seedanceStepIndex >= 0 && seedanceStepIndex < seedanceBatchQueue.length) ? seedanceStepIndex : 0;
    promptText = seedanceBatchQueue[idx]?.prompt_text || '';
    const pInput = document.getElementById('seedanceDebugPromptInput');
    if (pInput && promptText) pInput.value = promptText;
  }

  let imagePath = document.getElementById('seedanceDebugImageInput')?.value?.trim();
  if (!imagePath && seedanceBatchQueue.length > 0) {
    const idx = (seedanceStepIndex >= 0 && seedanceStepIndex < seedanceBatchQueue.length) ? seedanceStepIndex : 0;
    const curItem = seedanceBatchQueue[idx];
    const curMode = getSeedanceImageMode();
    if (curMode === 'subfolder' && curItem?.image_path) {
      imagePath = curItem.image_path;
    } else if (curMode === 'character_sheet') {
      imagePath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
    }
    const imgInput = document.getElementById('seedanceDebugImageInput');
    if (imgInput && imagePath) imgInput.value = imagePath;
  }

  writeConsoleLine(`[Seedance Debug] 🧪 กำลังทดสอบขั้นตอน "${stepName}"...`, 'system', 'seedanceConsole');

  try {
    const res = await jsonFetch('/api/seedance/debug-step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        step: stepName,
        model: model,
        aspect_ratio: aspectRatio,
        duration: duration,
        image_path: customOptions.image_path !== undefined ? customOptions.image_path : imagePath,
        prompt_text: customOptions.prompt_text !== undefined ? customOptions.prompt_text : promptText,
        click_generate: customOptions.click_generate || false,
        clear_mode: customOptions.clear_mode !== undefined ? customOptions.clear_mode : getSeedanceClearMode()
      })
    });

    if (res && res.ok) {
      writeConsoleLine(`[Seedance Debug] ✅ ${res.message || 'ดำเนินการสำเร็จ'}`, 'success', 'seedanceConsole');
      if (typeof showToast === 'function') showToast(`[Debug] ${res.message || stepName + ' สำเร็จ!'}`, 'success');
      return true;
    } else {
      const errMsg = res?.detail || res?.message || 'เกิดข้อผิดพลาด';
      writeConsoleLine(`[Seedance Debug Error] ❌ จุดที่ผิดพลาด (${stepName}): ${errMsg}`, 'error', 'seedanceConsole');
      if (typeof showToast === 'function') showToast(`[Debug Error] ${stepName}: ${errMsg}`, 'error');
      return false;
    }
  } catch (err) {
    writeConsoleLine(`[Seedance Debug Error] ❌ ${stepName}: ${err.message}`, 'error', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`[Debug Error] ${stepName}: ${err.message}`, 'error');
    return false;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = originalHtml;
    }
  }
}
window.executeSeedanceDebugStep = executeSeedanceDebugStep;

function autoFillSeedanceDebugInputs() {
  if (seedanceBatchQueue.length === 0) {
    alert('ยังไม่มีรายการในคิว กรุณาสแกนโฟลเดอร์ก่อน หรือสามารถพิมพ์ข้อความทดสอบลงในช่องได้โดยตรง');
    return;
  }
  const idx = (seedanceStepIndex >= 0 && seedanceStepIndex < seedanceBatchQueue.length) ? seedanceStepIndex : 0;
  const item = seedanceBatchQueue[idx];
  if (item) {
    const promptInput = document.getElementById('seedanceDebugPromptInput');
    const imgInput = document.getElementById('seedanceDebugImageInput');
    if (promptInput) promptInput.value = item.prompt_text || '';

    const curMode = getSeedanceImageMode();
    let imgPath = '';
    if (curMode === 'subfolder') {
      imgPath = item.image_path || '';
    } else if (curMode === 'character_sheet') {
      imgPath = document.getElementById('cfg_seedance_character_sheet')?.value.trim() || '';
    }
    if (imgInput) imgInput.value = imgPath;

    writeConsoleLine(`[Seedance Debug] 📋 ดึงข้อมูลทดสอบจากคิว [#${idx + 1}] ${item.subfolder_name} เรียบร้อยแล้ว`, 'info', 'seedanceConsole');
    if (typeof showToast === 'function') showToast(`ดึงข้อมูลจาก [#${idx + 1}] ${item.subfolder_name} สำเร็จ`, 'info');
  }
}
window.autoFillSeedanceDebugInputs = autoFillSeedanceDebugInputs;

async function browseSeedanceDebugImage() {
  try {
    const res = await jsonFetch('/api/seedance/browse-file', { method: 'POST' });
    if (res && res.path) {
      const input = document.getElementById('seedanceDebugImageInput');
      if (input) input.value = res.path;
      writeConsoleLine(`[Seedance Debug] 🖼️ เลือกไฟล์ภาพทดสอบ: ${res.path}`, 'info', 'seedanceConsole');
    }
  } catch (e) {
    console.error('Browse debug image error:', e);
  }
}
window.browseSeedanceDebugImage = browseSeedanceDebugImage;

function initSeedanceGenListeners() {
  const mainFolderInput = document.getElementById('cfg_seedance_main_folder');
  if (mainFolderInput) {
    const savedFolder = localStorage.getItem('seedance_main_folder');
    if (savedFolder && !mainFolderInput.value) {
      mainFolderInput.value = savedFolder;
    }
    mainFolderInput.addEventListener('input', () => {
      localStorage.setItem('seedance_main_folder', mainFolderInput.value);
      if (typeof debouncedUpdateSeedanceSubfoldersSummary === 'function') debouncedUpdateSeedanceSubfoldersSummary();
    });
    mainFolderInput.addEventListener('change', () => {
      localStorage.setItem('seedance_main_folder', mainFolderInput.value);
      if (typeof debouncedUpdateSeedanceSubfoldersSummary === 'function') debouncedUpdateSeedanceSubfoldersSummary();
    });
  }

  const browseFolderBtn = document.getElementById('browseSeedanceMainFolderBtn');
  if (browseFolderBtn) {
    browseFolderBtn.addEventListener('click', handleBrowseSeedanceFolder);
  }

  const pasteFolderBtn = document.getElementById('pasteSeedanceMainFolderBtn');
  if (pasteFolderBtn) {
    pasteFolderBtn.addEventListener('click', handlePasteSeedanceFolder);
  }

  const subfoldersInput = document.getElementById('cfg_seedance_subfolders');
  if (subfoldersInput) {
    const savedSub = localStorage.getItem('seedance_subfolders');
    if (savedSub && !subfoldersInput.value) {
      subfoldersInput.value = savedSub;
    }
    subfoldersInput.addEventListener('input', () => {
      localStorage.setItem('seedance_subfolders', subfoldersInput.value);
      if (typeof debouncedUpdateSeedanceSubfoldersSummary === 'function') debouncedUpdateSeedanceSubfoldersSummary();
    });
  }

  const promptFilesInput = document.getElementById('cfg_seedance_prompt_files');
  if (promptFilesInput) {
    const savedPromptFiles = localStorage.getItem('seedance_prompt_files');
    if (savedPromptFiles && !promptFilesInput.value) {
      promptFilesInput.value = savedPromptFiles;
    }
    promptFilesInput.addEventListener('input', () => {
      localStorage.setItem('seedance_prompt_files', promptFilesInput.value);
      if (typeof debouncedUpdateSeedanceSubfoldersSummary === 'function') debouncedUpdateSeedanceSubfoldersSummary();
    });
  }

  const imgSubfolderInput = document.getElementById('cfg_seedance_image_subfolder');
  if (imgSubfolderInput) {
    const savedSubfolder = localStorage.getItem('seedance_image_subfolder');
    if (savedSubfolder) {
      imgSubfolderInput.value = savedSubfolder;
    } else if (!imgSubfolderInput.value) {
      imgSubfolderInput.value = 'images';
    }
    imgSubfolderInput.addEventListener('input', () => {
      localStorage.setItem('seedance_image_subfolder', imgSubfolderInput.value);
    });
    imgSubfolderInput.addEventListener('change', () => {
      localStorage.setItem('seedance_image_subfolder', imgSubfolderInput.value);
    });
  }

  // Image Attachment Mode 3-Option Toggle Group
  const toggleButtons = document.querySelectorAll('.seedance-mode-toggle');
  toggleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mode');
      setSeedanceImageMode(mode);
      if (mode === 'subfolder' && typeof seedanceBatchQueue !== 'undefined' && seedanceBatchQueue.length > 0) {
        seedanceBatchQueue.forEach(it => {
          if (it.subfolder_image_paths && it.subfolder_image_paths.length > 0) {
            it.image_paths = it.subfolder_image_paths;
            it.image_files = it.subfolder_image_files;
            it.has_image = true;
          }
        });
      }
      renderSeedanceQueue();
    });
  });
  const savedMode = localStorage.getItem('seedance_image_mode') || 'subfolder';
  setSeedanceImageMode(savedMode);

  // Clear Mode 3-Option Toggle Group
  const clearToggleButtons = document.querySelectorAll('.seedance-clear-toggle');
  clearToggleButtons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const mode = btn.getAttribute('data-clear');
      setSeedanceClearMode(mode);
      await triggerSeedanceImmediateClear(mode);
    });
  });
  const savedClearMode = localStorage.getItem('seedance_clear_mode') || 'both';
  setSeedanceClearMode(savedClearMode);

  // Character Sheet Input & Buttons
  const charInput = document.getElementById('cfg_seedance_character_sheet');
  if (charInput) {
    const savedChar = localStorage.getItem('seedance_character_sheet');
    if (savedChar && !charInput.value) {
      charInput.value = savedChar;
    }
    charInput.addEventListener('input', () => {
      localStorage.setItem('seedance_character_sheet', charInput.value);
      renderSeedanceQueue();
    });
    charInput.addEventListener('change', () => {
      localStorage.setItem('seedance_character_sheet', charInput.value);
      renderSeedanceQueue();
    });
  }

  const browseCharBtn = document.getElementById('browseSeedanceCharSheetBtn');
  if (browseCharBtn) {
    browseCharBtn.addEventListener('click', handleBrowseSeedanceCharSheet);
  }

  const pasteCharBtn = document.getElementById('pasteSeedanceCharSheetBtn');
  if (pasteCharBtn) {
    pasteCharBtn.addEventListener('click', handlePasteSeedanceCharSheet);
  }

  // Quick Setting Buttons (Model, Ratio, Duration)
  document.querySelectorAll('.seedance-quick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-type');
      const val = btn.getAttribute('data-val');
      if (type === 'model') {
        const sel = document.getElementById('cfg_seedance_model');
        if (sel) sel.value = val;
      } else if (type === 'ratio') {
        const sel = document.getElementById('cfg_seedance_aspect_ratio');
        if (sel) sel.value = val;
      } else if (type === 'duration') {
        const sel = document.getElementById('cfg_seedance_duration');
        if (sel) sel.value = val;
      }
      updateSeedanceQuickBtnStyles();
      applySeedanceDirectSettings();
    });
  });

  // Dropdown change listeners
  ['cfg_seedance_model', 'cfg_seedance_aspect_ratio', 'cfg_seedance_duration'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => {
        updateSeedanceQuickBtnStyles();
        applySeedanceDirectSettings();
      });
    }
  });

  // Direct Settings Apply Button
  const applySettingsBtn = document.getElementById('btnApplySeedanceSettings');
  if (applySettingsBtn) {
    applySettingsBtn.addEventListener('click', () => {
      applySeedanceDirectSettings();
    });
  }

  // Preset Listeners
  const savePresetBtn = document.getElementById('saveSeedancePresetBtn');
  if (savePresetBtn) {
    savePresetBtn.addEventListener('click', () => {
      saveSeedancePreset();
    });
  }

  const deletePresetBtn = document.getElementById('deleteSeedancePresetBtn');
  if (deletePresetBtn) {
    deletePresetBtn.addEventListener('click', () => {
      deleteSeedancePreset();
    });
  }

  const presetSelect = document.getElementById('seedancePresetSelect');
  if (presetSelect) {
    presetSelect.addEventListener('change', () => {
      applySeedancePreset();
    });
  }

  updateSeedanceQuickBtnStyles();

  const scanBtn = document.getElementById('btnScanSeedanceBatch');
  if (scanBtn) scanBtn.addEventListener('click', scanSeedanceBatch);

  const clearBtn = document.getElementById('btnClearSeedanceBatch');
  if (clearBtn) clearBtn.addEventListener('click', clearSeedanceBatch);

  // Standalone Search & Download by Number (2 Buttons: Search & Download)
  const searchInput = document.getElementById('seedanceSearchNumberInput');
  if (searchInput) {
    const savedSearchNum = localStorage.getItem('seedance_search_number');
    if (savedSearchNum && !searchInput.value) {
      searchInput.value = savedSearchNum;
    }
    searchInput.addEventListener('input', () => {
      localStorage.setItem('seedance_search_number', searchInput.value);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchSeedancePromptsByNumber();
      }
    });
  }

  const searchFileInput = document.getElementById('seedanceSearchFileInput');
  if (searchFileInput) {
    const savedSearchFile = localStorage.getItem('seedance_search_file');
    if (savedSearchFile && !searchFileInput.value) {
      searchFileInput.value = savedSearchFile;
    }
    searchFileInput.addEventListener('input', () => {
      localStorage.setItem('seedance_search_file', searchFileInput.value);
    });
    searchFileInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchSeedancePromptsByNumber();
      }
    });
  }

  const searchBtn = document.getElementById('btnSeedanceSearchPrompts');
  if (searchBtn) {
    searchBtn.addEventListener('click', searchSeedancePromptsByNumber);
  }

  const dlBtn = document.getElementById('btnSeedanceDownloadVideo');
  if (dlBtn) {
    dlBtn.addEventListener('click', downloadSeedanceVideoFromSearch);
  }

  const runBtn = document.getElementById('runSeedanceBatchBtn');
  if (runBtn) runBtn.addEventListener('click', (e) => runSeedanceBatch(e.currentTarget));

  const checkBtn = document.getElementById('btnCheckSeedanceErrors');
  if (checkBtn) {
    checkBtn.addEventListener('click', checkSeedanceErrors);
  }

  const stopBtn = document.getElementById('btnSeedanceForceStop');
  if (stopBtn) stopBtn.addEventListener('click', stopSeedanceBatch);

  const clearConsoleBtn = document.getElementById('clearSeedanceConsoleBtn');
  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      const consoleBox = document.getElementById('seedanceConsole');
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared.</div>';
    });
  }

  const submitChk = document.getElementById('chkSeedanceClickSubmit');
  if (submitChk) {
    submitChk.addEventListener('change', () => {
      updateSeedanceRunButtonUI();
      renderSeedanceQueue();
    });
  }

  const selectAllBtn = document.getElementById('btnSeedanceSelectAll');
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      seedanceBatchQueue.forEach(item => { item.checked = true; });
      renderSeedanceQueue();
    });
  }

  const deselectAllBtn = document.getElementById('btnSeedanceDeselectAll');
  if (deselectAllBtn) {
    deselectAllBtn.addEventListener('click', () => {
      seedanceBatchQueue.forEach(item => { item.checked = false; });
      renderSeedanceQueue();
    });
  }

  // Load Seedance presets and initialize button UI immediately
  loadSeedancePresets();
  updateSeedanceRunButtonUI();
  setTimeout(() => {
    if (typeof updateSeedanceSubfoldersSummary === 'function') updateSeedanceSubfoldersSummary();
  }, 300);
}
window.initSeedanceGenListeners = initSeedanceGenListeners;

// Initial setup on load
async function initApp() {
  // 1. Load profiles first and populate dropdown immediately
  try {
    await loadProfiles();
  } catch (err) {
    console.error("Failed to load profiles on startup:", err);
  }

  // 2. Safely initialize UI modules
  try { initAllTooltips(); } catch (e) { console.error('initAllTooltips error:', e); }
  try { initModal(); } catch (e) { console.error('initModal error:', e); }
  try { loadSettings(); } catch (e) { console.error('loadSettings error:', e); }
  try { loadConfig(); } catch (e) { console.error('loadConfig error:', e); }
  try { loadImagePrompts(); } catch (e) { console.error('loadImagePrompts error:', e); }
  try { renderSeedanceQueue(); } catch (e) { console.error('renderSeedanceQueue error:', e); }
  try { renderVideoHelperBatchRows(); } catch (e) { console.error('renderVideoHelperBatchRows error:', e); }
  try { initTabNavigation(); } catch (e) { console.error('initTabNavigation error:', e); }
  try { initWorkflowActionListeners(); } catch (e) { console.error('initWorkflowActionListeners error:', e); }
  try { initFileImports(); } catch (e) { console.error('initFileImports error:', e); }
  try { initVideoGenListeners(); } catch (e) { console.error('initVideoGenListeners error:', e); }
  try { initSeedanceGenListeners(); } catch (e) { console.error('initSeedanceGenListeners error:', e); }
  try { initFacebookAutoPostListeners(); } catch (e) { console.error('initFacebookAutoPostListeners error:', e); }
  try { initMetaAutoPostListeners(); } catch (e) { console.error('initMetaAutoPostListeners error:', e); }
  try { initShopeeAffiliateListeners(); } catch (e) { console.error('initShopeeAffiliateListeners error:', e); }
  try { initVisualElementPicker(); } catch (e) { console.error('initVisualElementPicker error:', e); }
  try { setupLogStream(); } catch (e) { console.error('setupLogStream error:', e); }

  // 3. Load flow image models dynamically
  try {
    await loadFlowImageModels();
  } catch (e) {
    console.error('loadFlowImageModels error:', e);
  }

  // 4. Restore active tab
  try {
    restoreSavedTab();
  } catch (e) {
    console.error('restoreSavedTab error:', e);
  }

  // 5. Start periodic real-time status check every 3 seconds
  setInterval(updatePortStatus, 3000);
}

initApp();

// ==========================================
// FLOW KIT BATCH UPLOADER & SYNC CONTROLLER
// ==========================================

let flowScannedPairs = [];
try {
  Object.defineProperty(window, 'flowScannedPairs', {
    get: () => flowScannedPairs,
    set: (val) => { flowScannedPairs = val; },
    configurable: true
  });
} catch (e) {}
let flowProjectsList = [];
let flowKitUploaderListenersInitialized = false;

function renderFlowScannedGrid(...args) {
  return typeof renderScannedPairs === 'function' ? renderScannedPairs(...args) : null;
}
window.renderFlowScannedGrid = renderFlowScannedGrid;

function showBatchStatusSummaryModal(statusRes, pairsArray) {
  if (typeof Swal === 'undefined' || !statusRes) return;

  const pairs = Array.isArray(pairsArray) ? pairsArray : [];
  let items = Array.isArray(statusRes.items) && statusRes.items.length > 0
    ? [...statusRes.items]
    : pairs.map((p, i) => ({
        scene_id: p.scene_id,
        status: p.status || 'PENDING',
        error_message: p.error_message || '',
        order: p.order || i + 1,
        image_name: p.image_name,
        prompt_name: p.prompt_name,
      }));

  // Sort by scene order numerically
  items.sort((a, b) => {
    const pairA = pairs.find(p => p.scene_id === a.scene_id);
    const pairB = pairs.find(p => p.scene_id === b.scene_id);
    const orderA = (pairA && pairA.order) ? parseInt(pairA.order) : (a.order ? parseInt(a.order) : 999);
    const orderB = (pairB && pairB.order) ? parseInt(pairB.order) : (b.order ? parseInt(b.order) : 999);
    return orderA - orderB;
  });

  let rowsHtml = '';
  items.forEach((item, idx) => {
    const pair = pairs.find(p => p.scene_id === item.scene_id);
    const orderNum = (pair && pair.order) ? pair.order : (item.order || idx + 1);
    const sceneLabel = `ฉาก ${orderNum}`;
    const subName = pair ? (pair.image_name || pair.prompt_name || '') : (item.image_name || item.prompt_name || '');
    
    let statusBadge = '';
    let reasonText = '';
    
    if (item.status === 'COMPLETED') {
      statusBadge = '<span style="display: inline-block; padding: 2px 8px; border-radius: 4px; background: rgba(16, 185, 129, 0.2); color: #10b981; font-weight: 600; font-size: 0.82rem;">✅ สำเร็จ</span>';
      reasonText = '<span style="color: #a7f3d0;">สร้างวิดีโอสำเร็จเรียบร้อย</span>';
    } else if (item.status === 'FAILED') {
      const err = item.error_message || 'ติดขัดการประมวลผล';
      const isBlock = /safety|unsafe|content filter|policy|violat/i.test(err);
      const isNotFound = /as29s failed: \[5\]|not found/i.test(err);
      const isQuota = /quota|credit|billing|paygate|insufficient/i.test(err);
      const isTimeout = /timeout/i.test(err);
      
      statusBadge = '<span style="display: inline-block; padding: 2px 8px; border-radius: 4px; background: rgba(239, 68, 68, 0.2); color: #ef4444; font-weight: 600; font-size: 0.82rem;">❌ ล้มเหลว</span>';
      
      if (isBlock) {
        reasonText = '<span style="color: #fca5a5; font-weight: 500;">🚫 ติดระบบความปลอดภัย (Safety Filter / Policy Block)</span>';
      } else if (isNotFound) {
        reasonText = '<span style="color: #fca5a5; font-weight: 500;">❌ งานถูกยกเลิกบน Flow (ตรวจพบลักษณะต้องห้ามในภาพ/พรอพต์ เช่น ทารก/ความเสี่ยง)</span>';
      } else if (isQuota) {
        reasonText = '<span style="color: #fca5a5; font-weight: 500;">💳 โควตาหรือเครดิตบัญชีไม่เพียงพอ</span>';
      } else if (isTimeout) {
        reasonText = '<span style="color: #fca5a5; font-weight: 500;">⏱️ หมดเวลารอผลจากระบบ (Timeout)</span>';
      } else if (/is not defined|nameerror|typeerror/i.test(err)) {
        reasonText = `<span style="color: #fca5a5; font-weight: 500;">⚙️ ข้อผิดพลาดจากระบบคำนวณเวลา (${typeof escapeHtml === 'function' ? escapeHtml(err) : err})</span>`;
      } else {
        const safeErr = typeof escapeHtml === 'function' ? escapeHtml(err) : err;
        reasonText = `<span style="color: #fca5a5;">${safeErr}</span>`;
      }
    } else {
      statusBadge = '<span style="display: inline-block; padding: 2px 8px; border-radius: 4px; background: rgba(156, 163, 175, 0.2); color: #9ca3af; font-size: 0.82rem;">⏳ ดำเนินการ</span>';
      reasonText = '<span style="color: rgba(255,255,255,0.6);">กำลังประมวลผล</span>';
    }

    const rowBg = idx % 2 === 0 ? 'rgba(255, 255, 255, 0.02)' : 'rgba(255, 255, 255, 0.05)';
    rowsHtml += `
      <tr style="background: ${rowBg}; border-bottom: 1px solid rgba(255, 255, 255, 0.06);">
        <td style="padding: 8px 12px; font-weight: 500; color: #f1f5f9;">
          <div>${sceneLabel}</div>
          ${subName ? `<div style="font-size: 0.75rem; color: rgba(255,255,255,0.45); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 170px;" title="${subName}">${subName}</div>` : ''}
        </td>
        <td style="padding: 8px 12px; text-align: center;">${statusBadge}</td>
        <td style="padding: 8px 12px; line-height: 1.4;">${reasonText}</td>
      </tr>
    `;
  });

  const modalHtml = `
    <div style="text-align: left; margin-bottom: 14px;">
      <div style="font-size: 1.02rem; font-weight: 600; color: #f59e0b; margin-bottom: 6px; line-height: 1.5;">
        ⚠️ ประมวลผลเสร็จสิ้น: สำเร็จ ${statusRes.completed} ฉาก, ติดบล็อก/ล้มเหลว ${statusRes.failed} ฉาก (ตรวจสอบรายละเอียดในคอนโซลด้านล่าง)
      </div>
      <div style="font-size: 0.84rem; color: rgba(255,255,255,0.65);">
        ตารางสรุปผลการเจเนอเรทวิดีโอรายฉาก พร้อมสาเหตุที่พบ:
      </div>
    </div>
    <div style="max-height: 360px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; margin-bottom: 6px;">
      <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.85rem;">
        <thead>
          <tr style="background: rgba(255,255,255,0.08); border-bottom: 1px solid rgba(255,255,255,0.12); color: #cbd5e1;">
            <th style="padding: 9px 12px; width: 28%;">ฉาก</th>
            <th style="padding: 9px 12px; width: 22%; text-align: center;">สถานะ</th>
            <th style="padding: 9px 12px; width: 50%;">สาเหตุ / รายละเอียด</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="3" style="text-align: center; padding: 16px; color: rgba(255,255,255,0.5);">ไม่พบรายการฉาก</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  Swal.fire({
    icon: 'warning',
    title: 'รายงานผลการสร้างวิดีโอรายฉาก',
    html: modalHtml,
    width: '720px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    confirmButtonText: 'ตกลง (รับทราบ)',
    confirmButtonColor: '#f59e0b',
    allowOutsideClick: false,
    showConfirmButton: true,
  });
}

function showFlowBatchSubmittingModal({ projectName, totalScenes, videoModel, orientation, outputCount, durationSeconds, upscaleResolution, delayMin, delayMax, mode = 'i2v' }) {
  const isLandscape = orientation === 'LANDSCAPE' || orientation === 'HORIZONTAL';
  const orientationText = isLandscape ? 'แนวนอน (16:9 Landscape)' : 'แนวตั้ง (9:16 Portrait)';
  const modeText = mode === 'prompt_only' ? '⚡ Prompt-Only (Text-to-Video)' : '📸 Standard (Image-to-Video)';
  const modelClean = videoModel ? String(videoModel).replace(/^veo_3_1_/, '').replace(/_/g, ' ') : 'Default Veo Model';
  const upscaleText = upscaleResolution && upscaleResolution !== 'NONE' ? upscaleResolution.replace('VIDEO_RESOLUTION_', '') : 'ปิด (Original)';

  return Swal.fire({
    title: '🚀 กำลังส่งคำขอไปยังคิว Flow Kit...',
    width: '580px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    customClass: {
      popup: 'swal2-flowkit-popup'
    },
    html: `
      <div style="text-align: left; font-size: 0.88rem; line-height: 1.5; color: #e2e8f0;">
        <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; display: flex; align-items: center; gap: 12px;">
          <div style="font-size: 1.6rem; line-height: 1;">⏳</div>
          <div>
            <div style="font-weight: bold; color: #34d399; font-size: 0.95rem;">กำลังประมวลผลส่งงานเข้าคิว...</div>
            <div style="font-size: 0.8rem; color: #94a3b8;">ระบบกำลังรวบรวมข้อมูลและส่งงานไปยัง Google Flow ผ่าน Extension Bridge</div>
          </div>
        </div>

        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 12px 14px; margin-bottom: 12px;">
          <div style="font-weight: 600; font-size: 0.8rem; color: #94a3b8; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.04em;">
            📋 รายละเอียดงานที่กำลังส่ง (Batch Information)
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; font-size: 0.84rem;">
            <div>
              <span style="color: #64748b;">🎯 โปรเจกต์:</span>
              <div style="font-weight: 600; color: #60a5fa; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${projectName}">${projectName}</div>
            </div>
            <div>
              <span style="color: #64748b;">🎬 จำนวนฉาก:</span>
              <div style="font-weight: bold; color: #10b981;">${totalScenes} ฉาก</div>
            </div>
            <div>
              <span style="color: #64748b;">🤖 โมเดลวิดีโอ:</span>
              <div style="font-weight: 500; color: #c084fc; text-transform: capitalize;">${modelClean}</div>
            </div>
            <div>
              <span style="color: #64748b;">📐 ทิศทางภาพ:</span>
              <div style="font-weight: 500; color: #facc15;">${orientationText}</div>
            </div>
            <div>
              <span style="color: #64748b;">⏱️ ความยาว / Upscale:</span>
              <div style="font-weight: 500; color: #38bdf8;">${durationSeconds}s • ${upscaleText}</div>
            </div>
            <div>
              <span style="color: #64748b;">⏳ ช่วง Delay คิว:</span>
              <div style="font-weight: 500; color: #cbd5e1;">${delayMin} - ${delayMax} วินาที</div>
            </div>
          </div>
        </div>

        <div style="background: rgba(30, 41, 59, 0.5); border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px; padding: 12px 14px;">
          <div style="font-weight: 600; font-size: 0.8rem; color: #94a3b8; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.04em;">
            ⚙️ สิ่งที่ระบบกำลังทำขณะนี้ (Current Progress)
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px; font-size: 0.82rem;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: #34d399; font-weight: bold;">✓</span>
              <span style="color: #cbd5e1;">1. ตรวจสอบความถูกต้องของพรอพต์และไฟล์รูปภาพ</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: #34d399; font-weight: bold;">✓</span>
              <span style="color: #cbd5e1;">2. จัดเตรียมคิวงานในฐานข้อมูลภายใน (SQLite Tasks)</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: #60a5fa; font-weight: bold;">⏳</span>
              <span style="color: #93c5fd; font-weight: 600;">3. ส่งคำขอเข้าคิวงาน Google Flow ผ่าน Extension Bridge...</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: #64748b;">○</span>
              <span style="color: #64748b;">4. เริ่ม Background Worker และระบบตรวจสอบสถานะแบบเรียลไทม์</span>
            </div>
          </div>
        </div>
      </div>
    `,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    }
  });
}

function showFlowBatchResultModal({ successCount, failedCount, videoId }) {
  const isPartial = failedCount > 0;
  return Swal.fire({
    icon: isPartial ? 'warning' : 'success',
    title: isPartial ? '⚠️ ส่งคำขอเข้าคิวเรียบร้อย (มีบางฉากไม่ผ่าน)' : '✅ ส่งคำขอเข้าคิว Flow Kit สำเร็จแล้ว!',
    width: '560px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    customClass: {
      popup: 'swal2-flowkit-popup',
      confirmButton: 'swal2-flowkit-confirm-btn'
    },
    html: `
      <div style="text-align: left; font-size: 0.88rem; line-height: 1.5; color: #e2e8f0;">
        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 14px; margin-bottom: 12px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 6px;">
            <span style="color: #94a3b8;">✅ ส่งเข้าคิวสำเร็จ:</span>
            <strong style="color: #34d399; font-size: 1rem;">${successCount} ฉาก</strong>
          </div>
          ${isPartial ? `
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 6px;">
            <span style="color: #94a3b8;">❌ ส่งไม่ผ่าน/ล้มเหลว:</span>
            <strong style="color: #ef4444; font-size: 1rem;">${failedCount} ฉาก</strong>
          </div>` : ''}
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #64748b;">🆔 Video Container ID:</span>
            <span style="color: #94a3b8; font-family: monospace; font-size: 0.82rem;">${videoId || '--'}</span>
          </div>
        </div>

        <div style="background: rgba(16, 185, 129, 0.08); border-radius: 10px; padding: 10px 14px; border-left: 3px solid #10b981; font-size: 0.82rem; color: #cbd5e1;">
          🚀 ระบบเบื้องหลัง (Background Worker) กำลังเริ่มประมวลผลสร้างวิดีโอบน Google Flow แล้ว คุณสามารถติดตามความคืบหน้าแบบเรียลไทม์ได้ที่คอนโซลและตารางด้านล่าง
        </div>
      </div>
    `,
    confirmButtonText: 'ตกลง (เริ่มติดตามงาน)',
    timer: 3500,
    timerProgressBar: true
  });
}

function showFlowBatchErrorModal(errorMessage) {
  return Swal.fire({
    icon: 'error',
    title: '❌ ส่งคำขอไปยังคิว Flow Kit ล้มเหลว',
    width: '540px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    customClass: {
      popup: 'swal2-flowkit-popup'
    },
    html: `
      <div style="text-align: left; font-size: 0.88rem; line-height: 1.5; color: #e2e8f0;">
        <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; color: #fca5a5;">
          ${errorMessage}
        </div>
        <div style="font-size: 0.82rem; color: #94a3b8;">
          💡 กรุณาตรวจสอบว่าได้เปิดแท็บ Google Flow และส่วนขยาย Flow Kit Extension แสดงสถานะ Connected เรียบร้อยแล้ว
        </div>
      </div>
    `,
    confirmButtonText: 'ปิด',
    confirmButtonColor: '#ef4444'
  });
}

// ─── Flow Kit Live Batch Monitor Modal & Sound ───────────────
window.playFlowAlertSound = function(type = 'error') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(293.66, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.45);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch (_) {}
};
const playFlowAlertSound = window.playFlowAlertSound;

window.showFlowDesktopNotification = function(title, body) {
  try {
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(p => {
          if (p === 'granted') new Notification(title, { body });
        });
      }
    }
  } catch (_) {}
};
const showFlowDesktopNotification = window.showFlowDesktopNotification;

let flowBatchRunningInterval = null;
let flowBatchPORunningInterval = null;
let flowLiveModalOpen = false;
let flowLiveActiveVideoId = '';
let flowLiveCurrentPairs = [];

function setFlowBatchButtonRunning(btn, isRunning, defaultText = '🚀 Start Batch Upload', defaultBg = null) {
  const targetBtn = btn || (defaultBg && defaultBg.includes('#10b981')
    ? document.getElementById('btnProcessFlowKitBatch')
    : document.getElementById('btnProcessFlowKitBatchPO'));
  if (!targetBtn) return;
  if (isRunning) {
    targetBtn.dataset.state = 'running';
    targetBtn.innerHTML = '🛑 Force Stop';
    targetBtn.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
    targetBtn.style.boxShadow = '0 4px 12px rgba(239, 68, 68, 0.4)';
  } else {
    targetBtn.dataset.state = 'idle';
    targetBtn.innerHTML = defaultText || '🚀 Start Batch Upload';
    targetBtn.style.background = defaultBg || (targetBtn.id === 'btnProcessFlowKitBatchPO' ? 'linear-gradient(135deg, #a855f7, #7e22ce)' : 'linear-gradient(135deg, #10b981, #059669)');
    targetBtn.style.boxShadow = '';
  }
}
window.setFlowBatchButtonRunning = setFlowBatchButtonRunning;

function resetAllFlowBatchButtons() {
  const btn1 = document.getElementById('btnProcessFlowKitBatch');
  const btn2 = document.getElementById('btnProcessFlowKitBatchPO');
  if (btn1) setFlowBatchButtonRunning(btn1, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
  if (btn2) setFlowBatchButtonRunning(btn2, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
}
window.resetAllFlowBatchButtons = resetAllFlowBatchButtons;

async function triggerFlowKitForceStop(options = { showConfirm: true }) {
  if (options && options.showConfirm) {
    if (!confirm('คุณต้องการหยุดการทำงานทั้งหมด (Force Stop) ทันทีหรือไม่?')) {
      return false;
    }
  }

  // 1. Immediately close live status modal & hide floating pill
  if (flowLiveModalOpen) {
    flowLiveModalOpen = false;
    Swal.close();
  }
  updateFlowLiveFloatingPill(false);

  // 2. Clear running intervals
  if (flowBatchRunningInterval) {
    clearInterval(flowBatchRunningInterval);
    flowBatchRunningInterval = null;
  }
  if (flowBatchPORunningInterval) {
    clearInterval(flowBatchPORunningInterval);
    flowBatchPORunningInterval = null;
  }

  // 3. Reset buttons
  resetAllFlowBatchButtons();

  // 4. Request backend cancellation
  let cancelledCount = 0;
  try {
    const res = await jsonFetch('/api/requests/cancel-all', { method: 'POST' });
    cancelledCount = res?.cancelled_count || 0;
    logToConsole(`🛑 Force Stop: ยกเลิกงานในคิวทั้งหมดแล้ว (${cancelledCount} งาน)`, 'error');
  } catch (err) {
    console.error(err);
    logToConsole(`Error stopping batch: ${err.message || err}`, 'error');
  }

  // 5. Update status messages
  const msg1 = document.getElementById('flowKitMsg');
  if (msg1) {
    msg1.style.display = 'block';
    msg1.className = 'msg';
    msg1.style.color = '#ef4444';
    msg1.textContent = `🛑 สั่งหยุดการทำงานเรียบร้อยแล้ว (ยกเลิก ${cancelledCount} งาน)`;
  }
  const msg2 = document.getElementById('flowKitPOMsg');
  if (msg2) {
    msg2.style.display = 'block';
    msg2.className = 'msg';
    msg2.style.color = '#ef4444';
    msg2.textContent = `🛑 สั่งหยุดการทำงานเรียบร้อยแล้ว (ยกเลิก ${cancelledCount} งาน)`;
  }

  // 6. Refresh project stats if available
  if (typeof updateProjectStats === 'function') {
    try { updateProjectStats(); } catch (e) {}
  }
  return true;
}
window.triggerFlowKitForceStop = triggerFlowKitForceStop;

function renderFlowLiveSceneRowsHtml(pairs) {
  if (!pairs || pairs.length === 0) {
    return '<tr><td colspan="4" style="text-align: center; padding: 20px; color: #64748b;">ไม่มีรายการฉาก</td></tr>';
  }
  return pairs.map((pair, idx) => {
    const orderNum = pair.order || pair.index || idx + 1;
    const sceneName = pair.image_name || pair.prompt_name || `ฉาก ${orderNum}`;
    const status = pair.status || 'PENDING';
    const err = pair.error_message || '';
    const retryCount = pair.retry_count || 0;
    
    let badgeHtml = '';
    let detailHtml = '';
    let rowBg = idx % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'rgba(255,255,255,0.03)';
    
    if (status === 'COMPLETED') {
      badgeHtml = '<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(16, 185, 129, 0.2); color: #34d399; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(16, 185, 129, 0.4);">✅ สำเร็จ</span>';
      detailHtml = '<span style="color: #34d399;">สร้างวิดีโอเรียบร้อย</span>';
    } else if (status === 'PROCESSING') {
      rowBg = 'rgba(59, 130, 246, 0.12)';
      if (retryCount === 1) {
        badgeHtml = '<span class="flow-pulse-badge" style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.25); color: #fbbf24; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(245, 158, 11, 0.5);">🔄 ลองซ้ำ 1/2</span>';
        detailHtml = '<span style="color: #fbbf24; font-weight: 600;">⚡ กำลังลองซ้ำครั้งที่ 1/2...</span>';
      } else if (retryCount === 2) {
        badgeHtml = '<span class="flow-pulse-badge" style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.25); color: #fbbf24; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(245, 158, 11, 0.5);">🔄 ลองซ้ำ 2/2</span>';
        detailHtml = '<span style="color: #fbbf24; font-weight: 600;">⚡ กำลังลองซ้ำครั้งที่ 2/2...</span>';
      } else {
        badgeHtml = '<span class="flow-pulse-badge" style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(59, 130, 246, 0.3); color: #60a5fa; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(59, 130, 246, 0.5);">⏳ กำลังสร้าง</span>';
        detailHtml = '<span style="color: #93c5fd; font-weight: 600;">⚡ Google Flow กำลังเรนเดอร์วิดีโอ...</span>';
      }
    } else if (status === 'FAILED') {
      const isBlock = /safety|unsafe|content filter|policy|violat|third[- ]?party|copyright|person|celebrity/i.test(err);
      if (retryCount >= 2 || err.includes('ลองครบ 2 ครั้งแล้ว')) {
        badgeHtml = '<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.2); color: #f87171; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(239, 68, 68, 0.4);">❌ ล้มเหลว (ลองครบ 2 ครั้ง)</span>';
        detailHtml = `<span style="color: #fca5a5; word-break: break-all;" title="${escapeHtml(err)}">ลองครบ 2 ครั้งแล้ว ล้มเหลว: ${escapeHtml(err || 'สร้างไม่สำเร็จ')}</span>`;
      } else {
        badgeHtml = `<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(239, 68, 68, 0.2); color: #f87171; font-weight: 600; font-size: 0.75rem; border: 1px solid rgba(239, 68, 68, 0.4);">${isBlock ? '🚫 ติดบล็อก' : '❌ ล้มเหลว'}</span>`;
        detailHtml = `<span style="color: #fca5a5; word-break: break-all;" title="${escapeHtml(err)}">${escapeHtml(err || 'สร้างไม่สำเร็จ')}</span>`;
      }
    } else {
      // PENDING or QUEUED
      if (retryCount === 1 || err.includes('ลองซ้ำครั้งที่ 1/2')) {
        badgeHtml = '<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.18); color: #fcd34d; font-size: 0.75rem; border: 1px solid rgba(245, 158, 11, 0.35);">🔄 คิวลองซ้ำ 1/2</span>';
        detailHtml = '<span style="color: #fcd34d;">รอคิวลองซ้ำครั้งที่ 1/2...</span>';
      } else if (retryCount === 2 || err.includes('ลองซ้ำครั้งที่ 2/2')) {
        badgeHtml = '<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(245, 158, 11, 0.18); color: #fcd34d; font-size: 0.75rem; border: 1px solid rgba(245, 158, 11, 0.35);">🔄 คิวลองซ้ำ 2/2</span>';
        detailHtml = '<span style="color: #fcd34d;">รอคิวลองซ้ำครั้งที่ 2/2...</span>';
      } else {
        badgeHtml = '<span style="display: inline-block; padding: 3px 8px; border-radius: 6px; background: rgba(148, 163, 184, 0.15); color: #94a3b8; font-size: 0.75rem; border: 1px solid rgba(148, 163, 184, 0.25);">🕒 รอคิว</span>';
        detailHtml = '<span style="color: #64748b;">อยู่ในคิวประมวลผล</span>';
      }
    }

    return `
      <tr style="background: ${rowBg}; border-bottom: 1px solid rgba(255,255,255,0.05);" id="flowLiveRow_${orderNum}">
        <td style="padding: 8px 10px; text-align: center; font-weight: bold; color: ${status === 'PROCESSING' ? '#60a5fa' : '#94a3b8'}; vertical-align: middle;">
          ${orderNum}
        </td>
        <td style="padding: 8px 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; vertical-align: middle;" title="${escapeHtml(sceneName)}">
          <span style="font-weight: 600; color: #f1f5f9;">${escapeHtml(sceneName)}</span>
          ${pair.prompt_content ? `<div style="font-size: 0.72rem; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px;">${escapeHtml(pair.prompt_content)}</div>` : ''}
        </td>
        <td style="padding: 8px 10px; text-align: center; vertical-align: middle;">${badgeHtml}</td>
        <td style="padding: 8px 10px; line-height: 1.3; vertical-align: middle;">${detailHtml}</td>
      </tr>
    `;
  }).join('');
}

function updateFlowLiveFloatingPill(isRunning, pairs = null) {
  let pill = document.getElementById('btnFlowLiveFloatingPill');
  if (!isRunning) {
    if (pill) pill.style.display = 'none';
    return;
  }
  const currentPairs = pairs || flowLiveCurrentPairs || (flowScannedPairs || []).filter(p => p.checked !== false);
  const total = currentPairs.length;
  const completed = currentPairs.filter(p => p.status === 'COMPLETED').length;
  const failed = currentPairs.filter(p => p.status === 'FAILED').length;
  
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'btnFlowLiveFloatingPill';
    pill.className = 'flow-live-floating-pill';
    document.body.appendChild(pill);
    pill.addEventListener('click', () => {
      openFlowLiveStatusModal(flowLiveCurrentPairs, flowLiveActiveVideoId);
    });
  }

  pill.style.display = 'flex';
  pill.innerHTML = `
    <span class="flow-pulse-badge" style="font-size: 1.1rem; line-height: 1;">⚡</span>
    <span>กำลังสร้าง: ${completed}/${total}</span>
    ${failed > 0 ? `<span style="background: #ef4444; color: white; padding: 2px 7px; border-radius: 12px; font-size: 0.75rem;">${failed} ล้มเหลว</span>` : ''}
  `;
}

function openFlowLiveStatusModal(initialPairs = null, videoId = '') {
  flowLiveModalOpen = true;
  flowLiveActiveVideoId = videoId || flowLiveActiveVideoId;
  if (initialPairs && Array.isArray(initialPairs) && initialPairs.length > 0) {
    flowLiveCurrentPairs = initialPairs;
  } else if (!flowLiveCurrentPairs || flowLiveCurrentPairs.length === 0) {
    const checked = (flowScannedPairs || []).filter(p => p.checked !== false && (p.prompt_content || '').trim());
    flowLiveCurrentPairs = checked.length > 0 ? checked : (flowScannedPairs || []);
  }
  const pairs = flowLiveCurrentPairs;
  const total = pairs.length;
  const completed = pairs.filter(p => p.status === 'COMPLETED').length;
  const failed = pairs.filter(p => p.status === 'FAILED').length;
  const processing = pairs.filter(p => p.status === 'PROCESSING').length;
  const pending = pairs.filter(p => p.status === 'PENDING' || p.status === 'QUEUED' || !p.status).length;
  const percent = total > 0 ? Math.round(((completed + failed) / total) * 100) : 0;
  
  const activePair = pairs.find(p => p.status === 'PROCESSING') || null;
  const activeLabel = activePair ? (activePair.image_name || activePair.prompt_name || `ฉาก ${activePair.order || ''}`) : '';

  updateFlowLiveFloatingPill(false);

  Swal.fire({
    title: '🎬 ความคืบหน้าการสร้างวิดีโอ (Live Batch Monitor)',
    width: '760px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    customClass: {
      popup: 'swal2-flowkit-popup'
    },
    html: `
      <div id="flowLiveModalContent" style="text-align: left; font-size: 0.88rem; color: #e2e8f0;">
        <!-- Currently Active Scene Banner -->
        <div id="flowLiveActiveBanner" style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.15), rgba(168, 85, 247, 0.15)); border: 1px solid rgba(147, 197, 253, 0.3); border-radius: 14px; padding: 12px 16px; margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px;">
          <div style="display: flex; align-items: center; gap: 12px; overflow: hidden;">
            <div class="flow-pulse-badge" style="font-size: 1.6rem; line-height: 1;">⚡</div>
            <div style="overflow: hidden;">
              <div style="font-size: 0.78rem; font-weight: 600; color: #93c5fd; text-transform: uppercase; letter-spacing: 0.05em;">กำลังสร้างฉากปัจจุบัน (Current Active Scene)</div>
              <div id="flowLiveActiveTitle" style="font-weight: bold; font-size: 0.95rem; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${activeLabel ? `กำลังสร้าง: ${escapeHtml(activeLabel)}` : 'รอเริ่มประมวลผลฉากถัดไป...'}
              </div>
            </div>
          </div>
          <div id="flowLiveActiveBadge" style="flex-shrink: 0;">
            <span style="display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; background: ${activePair ? 'rgba(59, 130, 246, 0.25); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.4);' : 'rgba(148, 163, 184, 0.2); color: #94a3b8;'}">
              ${activePair ? '⏳ Processing' : '🕒 Queued'}
            </span>
          </div>
        </div>

        <!-- Progress Overview Bar & Counters -->
        <div style="background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 12px 16px; margin-bottom: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 0.8rem; color: #94a3b8;">ความคืบหน้ารวม</span>
            <span id="flowLiveProgressText" style="font-size: 0.82rem; font-weight: bold; color: #10b981;">
              ${completed + failed}/${total} ฉาก (${percent}%)
            </span>
          </div>
          <div style="width: 100%; height: 8px; background: rgba(0,0,0,0.4); border-radius: 4px; overflow: hidden; margin-bottom: 10px;">
            <div id="flowLiveProgressBar" style="width: ${percent}%; height: 100%; background: linear-gradient(90deg, #3b82f6, #10b981); transition: width 0.4s ease;"></div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; text-align: center; font-size: 0.78rem;">
            <div style="background: rgba(59, 130, 246, 0.1); border: 1px solid rgba(59, 130, 246, 0.2); border-radius: 8px; padding: 6px 4px;">
              <div style="color: #93c5fd;">⏳ กำลังสร้าง</div>
              <strong id="flowLiveCountProcessing" style="color: #60a5fa; font-size: 0.95rem;">${processing}</strong>
            </div>
            <div style="background: rgba(148, 163, 184, 0.1); border: 1px solid rgba(148, 163, 184, 0.2); border-radius: 8px; padding: 6px 4px;">
              <div style="color: #cbd5e1;">🕒 รอคิว</div>
              <strong id="flowLiveCountPending" style="color: #94a3b8; font-size: 0.95rem;">${pending}</strong>
            </div>
            <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 8px; padding: 6px 4px;">
              <div style="color: #a7f3d0;">✅ สำเร็จ</div>
              <strong id="flowLiveCountCompleted" style="color: #34d399; font-size: 0.95rem;">${completed}</strong>
            </div>
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 8px; padding: 6px 4px;">
              <div style="color: #fca5a5;">❌ ล้มเหลว</div>
              <strong id="flowLiveCountFailed" style="color: #ef4444; font-size: 0.95rem;">${failed}</strong>
            </div>
          </div>
        </div>

        <!-- Full Scene Status Table -->
        <div style="max-height: 280px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; background: rgba(0,0,0,0.2);">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.82rem;">
            <thead>
              <tr style="background: rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.1); color: #94a3b8; position: sticky; top: 0; z-index: 1;">
                <th style="padding: 8px 10px; width: 45px; text-align: center;">ลำดับ</th>
                <th style="padding: 8px 10px; width: 32%;">ฉาก / รายละเอียด</th>
                <th style="padding: 8px 10px; width: 22%; text-align: center;">สถานะ</th>
                <th style="padding: 8px 10px; width: 40%;">รายละเอียดข้อผิดพลาด/ความคืบหน้า</th>
              </tr>
            </thead>
            <tbody id="flowLiveSceneTableBody">
              ${renderFlowLiveSceneRowsHtml(pairs)}
            </tbody>
          </table>
        </div>

        <!-- Footer Control Buttons -->
        <div style="margin-top: 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
          <button id="btnFlowLiveForceStop" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; border-radius: 8px; padding: 8px 16px; font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
            🛑 Force Stop (หยุดทั้งหมด)
          </button>
          <button id="btnFlowLiveMinimize" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #e2e8f0; border-radius: 8px; padding: 8px 18px; font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
            👁️ ซ่อนหน้าต่าง (ทำงานในพื้นหลัง)
          </button>
        </div>
      </div>
    `,
    showConfirmButton: false,
    allowOutsideClick: false,
    allowEscapeKey: false,
    didOpen: () => {
      document.getElementById('btnFlowLiveMinimize')?.addEventListener('click', () => {
        flowLiveModalOpen = false;
        Swal.close();
        updateFlowLiveFloatingPill(true, flowLiveCurrentPairs);
      });
      document.getElementById('btnFlowLiveForceStop')?.addEventListener('click', async () => {
        await triggerFlowKitForceStop({ showConfirm: true });
      });
    }
  });
}

function updateFlowLiveStatusModal(statusRes, pairs = null) {
  const currentPairs = (pairs && pairs.length > 0) ? pairs : flowLiveCurrentPairs;
  if (!currentPairs || currentPairs.length === 0) return;
  flowLiveCurrentPairs = currentPairs;
  const total = currentPairs.length;
  const completed = currentPairs.filter(p => p.status === 'COMPLETED').length;
  const failed = currentPairs.filter(p => p.status === 'FAILED').length;
  const processing = currentPairs.filter(p => p.status === 'PROCESSING').length;
  const pending = currentPairs.filter(p => p.status === 'PENDING' || p.status === 'QUEUED' || !p.status).length;
  const percent = total > 0 ? Math.round(((completed + failed) / total) * 100) : 0;
  
  const tbody = document.getElementById('flowLiveSceneTableBody');
  if (tbody) {
    tbody.innerHTML = renderFlowLiveSceneRowsHtml(currentPairs);
    
    const cp = document.getElementById('flowLiveCountProcessing');
    const cpen = document.getElementById('flowLiveCountPending');
    const ccom = document.getElementById('flowLiveCountCompleted');
    const cf = document.getElementById('flowLiveCountFailed');
    if (cp) cp.textContent = processing;
    if (cpen) cpen.textContent = pending;
    if (ccom) ccom.textContent = completed;
    if (cf) cf.textContent = failed;
    
    const pText = document.getElementById('flowLiveProgressText');
    const pBar = document.getElementById('flowLiveProgressBar');
    if (pText) pText.textContent = `${completed + failed}/${total} ฉาก (${percent}%)`;
    if (pBar) pBar.style.width = `${percent}%`;
    
    const activePair = currentPairs.find(p => p.status === 'PROCESSING') || null;
    const activeLabel = activePair ? (activePair.image_name || activePair.prompt_name || `ฉาก ${activePair.order || ''}`) : '';
    const activeTitle = document.getElementById('flowLiveActiveTitle');
    const activeBadge = document.getElementById('flowLiveActiveBadge');
    if (activeTitle) {
      if (activePair) {
        if (activePair.retry_count === 1) {
          activeTitle.textContent = `กำลังสร้าง (กำลังลองซ้ำครั้งที่ 1/2): ${activeLabel}`;
        } else if (activePair.retry_count === 2) {
          activeTitle.textContent = `กำลังสร้าง (กำลังลองซ้ำครั้งที่ 2/2): ${activeLabel}`;
        } else {
          activeTitle.textContent = `กำลังสร้าง: ${activeLabel}`;
        }
      } else {
        activeTitle.textContent = percent === 100 ? '✅ ประมวลผลครบทุกฉากแล้ว' : 'รอเริ่มประมวลผลฉากถัดไป...';
      }
    }
    if (activeBadge) {
      if (activePair) {
        if (activePair.retry_count === 1 || activePair.retry_count === 2) {
          activeBadge.innerHTML = `<span style="display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; background: rgba(245, 158, 11, 0.25); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.5);">🔄 Retry ${activePair.retry_count}/2</span>`;
        } else {
          activeBadge.innerHTML = '<span style="display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; background: rgba(59, 130, 246, 0.25); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.4);">⏳ Processing</span>';
        }
      } else {
        activeBadge.innerHTML = percent === 100 
          ? '<span style="display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; background: rgba(16, 185, 129, 0.25); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.4);">✅ Complete</span>'
          : '<span style="display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: 600; background: rgba(148, 163, 184, 0.2); color: #94a3b8;">🕒 Waiting</span>';
      }
    }
  }

  const isRunning = Boolean(flowBatchRunningInterval || flowBatchPORunningInterval);
  if (!flowLiveModalOpen && isRunning) {
    updateFlowLiveFloatingPill(true, currentPairs);
  }
}

function showFlowLiveCompletedModal(statusRes, pairs) {
  flowLiveModalOpen = false;
  updateFlowLiveFloatingPill(false);
  resetAllFlowBatchButtons();
  if (flowBatchRunningInterval) {
    clearInterval(flowBatchRunningInterval);
    flowBatchRunningInterval = null;
  }
  if (flowBatchPORunningInterval) {
    clearInterval(flowBatchPORunningInterval);
    flowBatchPORunningInterval = null;
  }
  const total = statusRes?.total || (pairs ? pairs.length : 0);
  const completed = statusRes?.completed || 0;
  const failed = statusRes?.failed || 0;
  const isAllSuccess = Boolean(statusRes?.all_succeeded || (completed === total && failed === 0));

  Swal.fire({
    icon: isAllSuccess ? 'success' : 'warning',
    title: isAllSuccess ? '🎉 สร้างวิดีโอเสร็จสมบูรณ์ทุกฉากแล้ว!' : `⚠️ ประมวลผลเสร็จสิ้น: สำเร็จ ${completed} ฉาก, ไม่ผ่าน ${failed} ฉาก`,
    width: '760px',
    background: 'rgba(18, 22, 45, 0.98)',
    color: '#ffffff',
    customClass: {
      popup: 'swal2-flowkit-popup',
      confirmButton: 'swal2-flowkit-confirm-btn'
    },
    html: `
      <div style="text-align: left; font-size: 0.88rem; color: #e2e8f0;">
        <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; padding: 12px 16px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
          <div>✅ สำเร็จ: <strong style="color: #34d399; font-size: 1.05rem;">${completed}</strong> ฉาก</div>
          ${failed > 0 ? `<div>❌ ไม่ผ่าน: <strong style="color: #ef4444; font-size: 1.05rem;">${failed}</strong> ฉาก</div>` : ''}
          <div>📊 รวมทั้งหมด: <strong>${total}</strong> ฉาก</div>
        </div>
        <div style="max-height: 260px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; background: rgba(0,0,0,0.2); margin-bottom: 12px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 0.82rem;">
            <thead>
              <tr style="background: rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.1); color: #94a3b8; position: sticky; top: 0; z-index: 1;">
                <th style="padding: 8px 10px; width: 45px; text-align: center;">ลำดับ</th>
                <th style="padding: 8px 10px; width: 32%;">ฉาก</th>
                <th style="padding: 8px 10px; width: 22%; text-align: center;">สถานะ</th>
                <th style="padding: 8px 10px; width: 40%;">รายละเอียด</th>
              </tr>
            </thead>
            <tbody>
              ${renderFlowLiveSceneRowsHtml(pairs)}
            </tbody>
          </table>
        </div>
        <div style="font-size: 0.82rem; color: #94a3b8; text-align: center;">
          💡 หากกดดาวน์โหลด ไฟล์ ZIP จะประกอบด้วยวิดีโอทั้งหมด และรูปภาพจำลอง (.jpg) แทนที่ฉากที่ไม่ผ่าน
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: '📥 ดาวน์โหลดวิดีโอทั้งหมด (.ZIP)',
    cancelButtonText: 'ตกลง (ปิดหน้าต่าง)',
    confirmButtonColor: '#10b981',
    cancelButtonColor: '#64748b'
  }).then((result) => {
    if (result.isConfirmed) {
      const btnDl = document.getElementById('btnDownloadAllVideos') || document.getElementById('btnDownloadAllVideosPO');
      if (btnDl) btnDl.click();
    }
  });
}

function initFlowKitUploaderListeners() {
  if (flowKitUploaderListenersInitialized) return;
  flowKitUploaderListenersInitialized = true;

  // Initialize dropdowns with a default tier on startup
  updateFlowVideoModelDropdowns('PAYGATE_TIER_TWO');
  initFlowGeminiKey();

  // 1. Sync Inputs between Selenium and Flow Kit
  const syncInputs = (id1, id2) => {
    const el1 = document.getElementById(id1);
    const el2 = document.getElementById(id2);
    if (el1 && el2) {
      el1.addEventListener('input', (e) => {
        el2.value = e.target.value;
        calculateFlowKitPaths();
      });
      el2.addEventListener('input', (e) => {
        el1.value = e.target.value;
        calculateFlowKitPaths();
      });
    }
  };
  syncInputs('cfg_video_lakorn_path', 'cfg_flow_lakorn_path');
  syncInputs('cfg_video_lakorn_ton', 'cfg_flow_lakorn_ton');
  syncInputs('cfg_video_lakorn_ep', 'cfg_flow_lakorn_ep');

  // 2. Set Default Project button
  document.getElementById('setFlowProjectDefaultBtn')?.addEventListener('click', () => {
    const val = document.getElementById('cfg_flow_project_dropdown')?.value;
    if (val) {
      localStorage.setItem('flowkit_default_project_id', val);
      showToast('บันทึกโปรเจกต์เริ่มต้นเรียบร้อยแล้ว', 'success');
    }
  });

  // 3. Folder Browse Button
  document.getElementById('browseFlowLakornPathBtn')?.addEventListener('click', async () => {
    try {
      const res = await jsonFetch('/api/batch-uploader/browse-folder', { method: 'POST' });
      if (res && res.path) {
        const input = document.getElementById('cfg_flow_lakorn_path');
        const selInput = document.getElementById('cfg_video_lakorn_path');
        if (input) {
          input.value = res.path;
          input.dispatchEvent(new Event('input'));
        }
        if (selInput) {
          selInput.value = res.path;
          selInput.dispatchEvent(new Event('input'));
        }
        calculateFlowKitPaths();
      }
    } catch (err) {
      console.error('Failed to browse folder:', err);
    }
  });

  // 4. Scan & Sync Button
  document.getElementById('btnScanFlowKit')?.addEventListener('click', async () => {
    const sbPath = document.getElementById('lbl_resolved_storyboard_path')?.textContent;
    const prPath = document.getElementById('lbl_resolved_prompt_path')?.textContent;
    
    const msg = document.getElementById('flowKitMsg');
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg';
      msg.style.color = '#8da6ff';
      msg.textContent = 'Scanning directories...';
    }
    
    if (!sbPath || sbPath === '--' || !prPath || prPath === '--') {
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = 'กรุณากรอกละคร Path, ตอน และ EP ให้ครบถ้วนเพื่อคำนวณพาธโฟลเดอร์';
      }
      return;
    }
    
    try {
      const res = await jsonFetch('/api/batch-uploader/scan', {
        method: 'POST',
        body: JSON.stringify({
          images_dir: sbPath,
          prompts_dir: prPath
        })
      });
      if (res && res.pairs) {
        flowScannedPairs = res.pairs;
        renderScannedPairs();
        if (msg) {
          msg.className = 'msg';
          msg.style.color = '#10b981';
          msg.textContent = `สแกนสำเร็จ พบทั้งหมด ${res.pairs.length} ฉาก`;
        }
      } else {
        if (msg) {
          msg.className = 'msg error';
          msg.style.color = '#f56565';
          msg.textContent = 'ไม่พบข้อมูลจากการสแกน';
        }
      }
    } catch (err) {
      console.error(err);
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = `สแกนล้มเหลว: ${err.message || err}`;
      }
    }
  });

  // 5. Toggle All Scenes Selection
  document.getElementById('toggleAllFlowKitScenesBtn')?.addEventListener('click', () => {
    const allChecked = flowScannedPairs.every(p => p.checked !== false);
    flowScannedPairs.forEach(p => p.checked = !allChecked);
    renderScannedPairs();
  });

  // 5.5 Range Selection Handling
  function applyFlowRangeSelection() {
    const rangeInput = document.getElementById('cfg_flow_select_range');
    if (!rangeInput) return;
    const val = rangeInput.value.trim();
    if (!val) return;
    
    const selectedIndices = parseRangeString(val);
    console.log("applyFlowRangeSelection parsed indices:", Array.from(selectedIndices));

    const isPromptOnly = flowScannedPairs.every(p => !p.image_path);
    if (!isPromptOnly) {
      const missingImageIndices = [];
      selectedIndices.forEach(idxNum => {
        const pair = flowScannedPairs[idxNum - 1];
        if (pair && (!pair.image_path || !pair.image_name)) {
          missingImageIndices.push(idxNum);
        }
      });
      
      if (missingImageIndices.length > 0) {
        alert(`⚠️ คำเตือน: ลำดับต่อไปนี้ไม่มีรูปภาพประกอบ: ${missingImageIndices.sort((a, b) => a - b).join(', ')}`);
      }
    }
    
    flowScannedPairs.forEach((p, idx) => {
      const orderIdx = idx + 1;
      p.checked = selectedIndices.has(orderIdx);
      console.log(`Pair order ${orderIdx} (name: ${p.image_name || p.prompt_name}) matches selection: ${p.checked}`);
    });
    
    renderScannedPairs();
  }

  function parseRangeString(rangeStr) {
    const selected = new Set();
    if (!rangeStr) return selected;
    
    const parts = rangeStr.split(',');
    for (let part of parts) {
      part = part.trim();
      if (!part) continue;
      
      if (part.includes('-')) {
        const bounds = part.split('-');
        if (bounds.length === 2) {
          const start = parseInt(bounds[0].trim(), 10);
          const end = parseInt(bounds[1].trim(), 10);
          if (!isNaN(start) && !isNaN(end)) {
            const min = Math.min(start, end);
            const max = Math.max(start, end);
            for (let i = min; i <= max; i++) {
              selected.add(i);
            }
          }
        }
      } else {
        const val = parseInt(part, 10);
        if (!isNaN(val)) {
          selected.add(val);
        }
      }
    }
    return selected;
  }

  document.getElementById('cfg_flow_select_range')?.addEventListener('change', applyFlowRangeSelection);
  document.getElementById('cfg_flow_select_range')?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/[^0-9\-\,\s]/g, '');
  });
  document.getElementById('cfg_flow_select_range')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      applyFlowRangeSelection();
    }
  });
  document.getElementById('btnApplyFlowRange')?.addEventListener('click', applyFlowRangeSelection);

  // 6. Process Batch Button
  document.getElementById('btnProcessFlowKitBatch')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnProcessFlowKitBatch');
    const msg = document.getElementById('flowKitMsg');
    
    // If already running, clicking acts as Force Stop
    if (btn && btn.dataset.state === 'running') {
      await triggerFlowKitForceStop({ showConfirm: true });
      return;
    }

    const project = document.getElementById('cfg_flow_project_dropdown')?.value;
    const orientation = document.getElementById('cfg_flow_orientation')?.value;
    const videoModel = document.getElementById('cfg_flow_video_model')?.value || null;
    const outputCount = parseInt(document.getElementById('cfg_flow_output_count')?.value, 10) || 1;
    const upscaleResolution = document.getElementById('cfg_flow_upscale_auto')?.value || 'NONE';
    
    if (!project) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = 'กรุณาเลือกโปรเจกต์ Google Flow ก่อนเริ่มสร้าง';
      }
      return;
    }
    
    const validPairs = flowScannedPairs.filter(p => p.checked !== false && p.prompt_content.trim());
    if (validPairs.length === 0) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = 'ไม่มีฉากที่เลือกและมีข้อความพรอพต์ในการส่งเจเนอเรท';
      }
      return;
    }
    
    if (msg) {
      msg.style.display = 'block';
      msg.style.color = '#8da6ff';
      msg.textContent = 'กำลังส่งคำขอไปยังคิว Flow Kit...';
    }

    const projectSelect = document.getElementById('cfg_flow_project_dropdown');
    const projectName = projectSelect?.selectedOptions?.[0]?.textContent || project;
    const delayMin = parseFloat(document.getElementById('cfg_flowkit_worker_delay_min')?.value) || 10.0;
    const delayMax = parseFloat(document.getElementById('cfg_flowkit_worker_delay_max')?.value) || 20.0;
    const durationSeconds = 5;

    showFlowBatchSubmittingModal({
      projectName,
      totalScenes: validPairs.length,
      videoModel,
      orientation,
      outputCount,
      durationSeconds,
      upscaleResolution,
      delayMin,
      delayMax,
      mode: 'i2v'
    });
    
    const videoConsole = document.getElementById('videoConsole');
    if (videoConsole) {
      videoConsole.innerHTML = '<div class="console-line system">Starting Flow Kit Batch Generation...</div>';
    }
    
    const logToConsole = (text, type = 'info') => {
      if (!videoConsole) return;
      const div = document.createElement('div');
      div.className = `console-line ${type}`;
      div.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
      videoConsole.appendChild(div);
      videoConsole.scrollTop = videoConsole.scrollHeight;
    };

    try {
      const payload = {
        project_id: project,
        orientation: orientation,
        pairs: validPairs.map(p => ({
          image_path: p.image_path,
          prompt_path: p.prompt_path || null,
          prompt_content: p.prompt_content
        })),
        video_model: videoModel,
        output_count: outputCount,
        duration_seconds: durationSeconds,
        upscale_resolution: upscaleResolution,
        delay_min: delayMin,
        delay_max: delayMax
      };
      
      logToConsole(`Submitting batch of ${validPairs.length} scenes to Project ID: ${project}...`);
      
      const res = await jsonFetch('/api/batch-uploader/process', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      
      if (res && res.results) {
        const queued = res.results.filter(r => r.status === 'QUEUED');
        const failed = res.results.filter(r => r.status === 'FAILED');

        logToConsole(`Batch submitted successfully! Video Container ID: ${res.video_id}`, 'success');
        logToConsole(`Queued: ${queued.length} scenes, Failed: ${failed.length} scenes.`);
        
        res.results.forEach((r, idx) => {
          const matchedPair = validPairs[idx] || (r.image_path ? flowScannedPairs.find(p => p.image_path === r.image_path) : null);
          if (matchedPair) {
            matchedPair.scene_id = r.scene_id;
            matchedPair.status = r.status === 'QUEUED' ? 'PENDING' : 'FAILED';
            if (r.error) matchedPair.error_message = r.error;
          }
          if (r.status === 'QUEUED') {
            logToConsole(`Scene queued: Image path: ${r.image_path || 'None'}, Media ID: ${r.media_id || 'None'}`, 'success');
          } else {
            logToConsole(`Scene failed: Image path: ${r.image_path || 'None'}, Error: ${r.error}`, 'error');
          }
        });
        renderScannedPairs();
        
        if (msg) {
          msg.className = 'msg';
          msg.style.color = failed.length > 0 ? '#f59e0b' : '#10b981';
          msg.textContent = `ส่งคำขอเจเนอเรทสำเร็จทั้งหมด ${queued.length} ฉาก (ล้มเหลว ${failed.length} ฉาก)`;
        }

        // Toggle button to Force Stop state, open Live Batch Monitor modal, and poll for completion
        if (queued.length > 0) {
          setFlowBatchButtonRunning(btn, true, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
          
          // Open central Live Batch Monitor modal for the submitted validPairs only
          openFlowLiveStatusModal(validPairs, res.video_id);

          if (flowBatchRunningInterval) clearInterval(flowBatchRunningInterval);
          const loggedStatusKeys = new Set();
          flowBatchRunningInterval = setInterval(async () => {
            try {
              const statusRes = await jsonFetch(`/api/requests/batch-status?video_id=${res.video_id || ''}`);
              if (!statusRes) return;

              // Real-time per-scene monitoring and alerting
              if (statusRes.items && Array.isArray(statusRes.items)) {
                let statusChanged = false;
                statusRes.items.forEach(item => {
                  const pair = flowScannedPairs.find(p => p.scene_id === item.scene_id);
                  const validPair = validPairs.find(p => p.scene_id === item.scene_id);
                  [pair, validPair].forEach(target => {
                    if (!target) return;
                    if (item.retry_count !== undefined) target.retry_count = item.retry_count;
                    if (item.prompt_content) target.prompt_content = item.prompt_content;
                  });
                  if (pair && (pair.status !== item.status || pair.error_message !== item.error_message || pair.retry_count !== item.retry_count)) {
                    pair.status = item.status;
                    pair.error_message = item.error_message;
                    pair.retry_count = item.retry_count || 0;
                    if (validPair) {
                      validPair.status = item.status;
                      validPair.error_message = item.error_message;
                      validPair.retry_count = item.retry_count || 0;
                    }
                    statusChanged = true;
                    
                    const sceneTitle = pair.image_name || pair.prompt_name || `ฉาก ${pair.order || ''}`;
                    const logKey = `${item.id}_${item.status}_${item.retry_count || 0}`;
                    if (!loggedStatusKeys.has(logKey)) {
                      loggedStatusKeys.add(logKey);
                      if (item.status === 'PROCESSING') {
                        if (item.retry_count === 1) {
                          logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 1/2: ${sceneTitle}...`, 'warning');
                        } else if (item.retry_count === 2) {
                          logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 2/2: ${sceneTitle}...`, 'warning');
                        } else {
                          logToConsole(`⏳ กำลังสร้างวิดีโอ: ${sceneTitle}...`, 'info');
                        }
                      } else if (item.status === 'COMPLETED') {
                        logToConsole(`✅ สำเร็จ: ${sceneTitle} สร้างวิดีโอเรียบร้อย`, 'success');
                      } else if (item.status === 'FAILED') {
                        const err = item.error_message || 'ติดขัดการประมวลผล';
                        const isBlock = /safety|unsafe|content filter|policy|violat/i.test(err);
                        const label = isBlock ? '🚫 ติดบล็อกความปลอดภัย' : '❌ ล้มเหลว';
                        logToConsole(`${label}: ${sceneTitle} - ${err}`, 'error');
                        playFlowAlertSound('error');
                        showFlowDesktopNotification(`⚠️ แจ้งเตือน: ${sceneTitle} ${label}`, err);
                      }
                    }
                  }
                });
                if (statusChanged) {
                  renderScannedPairs();
                  renderSafetyResolutionSection();
                }
              }

              // Update Live Modal & Floating Pill for the submitted validPairs
              updateFlowLiveStatusModal(statusRes, validPairs);

              // Check if batch is completed
              const allPairsFinished = validPairs.length > 0 &&
                validPairs.every(vp => vp.status === 'COMPLETED' || vp.status === 'FAILED');
              const isBatchDone = Boolean(
                statusRes.done ||
                allPairsFinished ||
                (statusRes.total > 0 && (statusRes.completed + statusRes.failed) >= statusRes.total)
              );

              if (isBatchDone) {
                if (flowBatchRunningInterval) {
                  clearInterval(flowBatchRunningInterval);
                  flowBatchRunningInterval = null;
                }
                resetAllFlowBatchButtons();
                updateFlowLiveFloatingPill(false);
                renderScannedPairs();
                renderSafetyResolutionSection();
                
                if (msg) {
                  if (statusRes.all_succeeded) {
                    msg.className = 'msg';
                    msg.style.color = '#10b981';
                    msg.textContent = `🎉 เจเนอเรทเสร็จสมบูรณ์ทุกฉากแล้ว (${statusRes.completed}/${statusRes.total} ฉาก) ✅`;
                    playFlowAlertSound('success');
                    showFlowDesktopNotification('🎉 Flow Kit Success', 'สร้างวิดีโอเสร็จสมบูรณ์ครบทุกฉากแล้ว');
                  } else {
                    const failText = `⚠️ ประมวลผลเสร็จสิ้น: สำเร็จ ${statusRes.completed} ฉาก, ติดบล็อก/ล้มเหลว ${statusRes.failed} ฉาก (ตรวจสอบรายละเอียดในคอนโซลด้านล่าง)`;
                    msg.className = 'msg error';
                    msg.style.color = '#ef4444';
                    msg.textContent = failText;
                    playFlowAlertSound('error');
                  }
                }
                showFlowLiveCompletedModal(statusRes, validPairs);
              }
            } catch (pErr) {
              console.error('Error during batch status polling:', pErr);
            }
          }, 3000);
        } else {
          setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatch') || btn, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
          updateFlowLiveFloatingPill(false);
        }
      } else {
        setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatch') || btn, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
        showFlowBatchErrorModal('ส่งคำขอล้มเหลว: ไม่พบผลลัพธ์จากเซิร์ฟเวอร์');
        if (msg) {
          msg.className = 'msg error';
          msg.style.color = '#f56565';
          msg.textContent = 'ส่งคำขอล้มเหลว: ไม่พบผลลัพธ์จากเซิร์ฟเวอร์';
        }
      }
    } catch (err) {
      console.error(err);
      logToConsole(`Error submitting batch: ${err.message || err}`, 'error');
      setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatch') || btn, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
      showFlowBatchErrorModal(`ส่งคำขอล้มเหลว: ${err.message || err}`);
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = `ส่งคำขอล้มเหลว: ${err.message || err}`;
      }
    }
  });

  document.getElementById('btnCancelFlowKitBatch')?.addEventListener('click', async () => {
    if (!confirm('คุณต้องการยกเลิกงานที่ค้างในคิวทั้งหมดและหยุดการพยายามยิงซ้ำ (Retry) หรือไม่?')) {
      return;
    }
    const msg = document.getElementById('flowKitMsg');
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg';
      msg.style.color = '#fff';
      msg.textContent = 'กำลังทำการยกเลิก...';
    }
    try {
      const res = await jsonFetch('/api/requests/cancel-all', { method: 'POST' });
      if (res && res.ok) {
        logToConsole(`ยกเลิกงานในคิวทั้งหมดสำเร็จ (ยกเลิกไป ${res.cancelled_count} งาน)`);
        if (msg) {
          msg.className = 'msg';
          msg.style.color = '#10b981';
          msg.textContent = `ยกเลิกงานทั้งหมดเรียบร้อยแล้ว (จำนวน ${res.cancelled_count} งาน)`;
        }
      } else {
        throw new Error('ไม่สามารถยกเลิกได้');
      }
    } catch (err) {
      console.error(err);
      logToConsole(`Error cancelling batch: ${err.message || err}`, 'error');
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = `เกิดข้อผิดพลาด: ${err.message || err}`;
      }
    }
    setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatch'), false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
    if (flowBatchRunningInterval) {
      clearInterval(flowBatchRunningInterval);
      flowBatchRunningInterval = null;
    }
    updateProjectStats();
  });
  
  updateProjectStats();
  setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatch'), false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
  setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatchPO'), false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
}

async function loadFlowKitProjects() {
  loadFlowImageModels();
  try {
    const res = await jsonFetch('/api/batch-uploader/flow-projects');
    const dropdown = document.getElementById('cfg_flow_project_dropdown');
    const poDropdown = document.getElementById('cfg_flow_po_project_dropdown');
    if (res && res.projects) {
      flowProjectsList = res.projects;
      
      const populate = (dd, isPo = false) => {
        if (!dd) return;
        dd.innerHTML = '';
        res.projects.forEach(p => {
          const opt = document.createElement('option');
          opt.value = p.id;
          let displayName = p.name || '';
          if (!displayName || displayName.startsWith('Synced Project')) {
            for (const [presetKey, presetVal] of Object.entries(globalFlowVideoPresets || {})) {
              if (presetVal && presetVal.project_id && presetVal.project_id.toLowerCase() === p.id.toLowerCase()) {
                displayName = presetKey;
                break;
              }
            }
            if (!displayName || displayName.startsWith('Synced Project')) {
              for (const [presetKey, presetVal] of Object.entries(globalFlowPoPresets || {})) {
                if (presetVal && presetVal.project_id && presetVal.project_id.toLowerCase() === p.id.toLowerCase()) {
                  displayName = presetKey;
                  break;
                }
              }
            }
          }
          const shortId = p.id.slice(0, 8);
          if (displayName && !displayName.includes(shortId)) {
            opt.textContent = `${displayName} (${shortId})`;
          } else {
            opt.textContent = displayName || shortId;
          }
          dd.appendChild(opt);
        });
        
        let targetProjId = '';
        if (dd.id === 'cfg_flow_image_project_dropdown') {
          targetProjId = localStorage.getItem('flowkit_image_project_id') || '';
        } else if (!isPo) {
          const lastPreset = localStorage.getItem('flowVideoLastPreset') || '';
          targetProjId = (lastPreset && globalFlowVideoPresets[lastPreset]) ? (globalFlowVideoPresets[lastPreset].project_id || '') : '';
        }
        
        if (targetProjId && res.projects.some(p => p.id === targetProjId)) {
          dd.value = targetProjId;
        } else {
          const savedDefault = localStorage.getItem('flowkit_default_project_id');
          if (savedDefault && res.projects.some(p => p.id === savedDefault)) {
            dd.value = savedDefault;
          } else if (res.projects.length > 0) {
            dd.value = res.projects[0].id;
          }
        }
      };
      
      populate(dropdown, false);
      populate(poDropdown, true);
      const imgDd = document.getElementById('cfg_flow_image_project_dropdown');
      if (imgDd) {
        populate(imgDd, true);
        if (!imgDd.dataset.changeHandlerAttached) {
          imgDd.dataset.changeHandlerAttached = 'true';
          imgDd.addEventListener('change', (e) => {
            localStorage.setItem('flowkit_image_project_id', e.target.value);
            console.log('Saved selected image project ID to localStorage:', e.target.value);
          });
        }
      }
      await updateProjectStats();
    }
  } catch (err) {
    console.error('Failed to load Flow Kit projects:', err);
  }
}

async function updateProjectStats() {
  return; // Disabled Project Scene Statuses section
}

async function updateProjectStats_disabled() {
  const genMode = document.getElementById('cfg_video_gen_mode')?.value;
  let projectId = '';
  if (genMode === 'flow_kit_prompt_only') {
    projectId = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  } else {
    projectId = document.getElementById('cfg_flow_project_dropdown')?.value;
  }
  
  const statsDiv = document.getElementById('flow_downloader_stats');
  if (!projectId) {
    if (statsDiv) statsDiv.style.display = 'none';
    return;
  }
  
  try {
    const res = await jsonFetch(`/api/batch-uploader/project-stats?project_id=${projectId}`);
    const statsDiv = document.getElementById('flow_downloader_stats');
    
    if (res && statsDiv) {
      const createdCount = res.created_list ? res.created_list.length : 0;
      const pendingCount = res.pending_list ? res.pending_list.length : 0;
      
      document.getElementById('flow_stats_created_count').textContent = createdCount;
      document.getElementById('flow_stats_upscaled').textContent = res.upscaled_scenes;
      document.getElementById('flow_stats_remaining').textContent = res.remaining_scenes;
      document.getElementById('flow_stats_pending_count').textContent = pendingCount;
      
      let currentFilter = 'all';
      
      const renderFilteredTable = (filterMode) => {
        currentFilter = filterMode;
        
        // Highlight active filter chip
        const filters = {
          'all': 'badge_filter_all',
          'created': 'badge_filter_created',
          'upscaled': 'badge_filter_upscaled',
          'remaining': 'badge_filter_remaining',
          'pending': 'badge_filter_pending'
        };
        
        Object.keys(filters).forEach(k => {
          const el = document.getElementById(filters[k]);
          if (el) {
            if (k === filterMode) {
              el.style.background = 'rgba(255, 255, 255, 0.15)';
              el.style.borderColor = 'rgba(255, 255, 255, 0.25)';
            } else {
              el.style.background = 'rgba(255, 255, 255, 0.05)';
              el.style.borderColor = 'transparent';
            }
          }
        });
        
        let filtered = res.all_scenes || [];
        if (filterMode === 'created') {
          filtered = filtered.filter(item => item.has_video);
        } else if (filterMode === 'upscaled') {
          filtered = filtered.filter(item => item.has_upscale);
        } else if (filterMode === 'remaining') {
          filtered = filtered.filter(item => item.has_video && !item.has_upscale);
        } else if (filterMode === 'pending') {
          filtered = filtered.filter(item => !item.has_video);
        }
        
        const tbody = document.getElementById('flow_stats_table_body');
        if (tbody) {
          if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="padding: 16px; text-align: center; color: rgba(255,255,255,0.4);">ไม่พบรายการที่ตรงกับเงื่อนไขการกรอง</td></tr>`;
            return;
          }
          
          tbody.innerHTML = filtered.map(item => {
            const orientStr = item.orientation === 'VERTICAL' ? 'แนวตั้ง 📱' : 'แนวนอน 🖥️';
            
            let videoStatus = '';
            if (item.has_video) {
              videoStatus = '<span style="color: #8da6ff; font-weight: bold;">สร้างแล้ว 🎬</span>';
            } else {
              videoStatus = '<span style="color: rgba(255,255,255,0.35);">ยังไม่ได้สร้าง ⏳</span>';
            }
            
            let upscaleStatus = '';
            if (item.has_upscale) {
              upscaleStatus = '<span style="color: #5eff5e; font-weight: bold;">ขยายแล้ว ⚡</span>';
            } else if (item.has_video) {
              upscaleStatus = '<span style="color: #ffb86c;">ยังไม่ได้ขยาย ⏳</span>';
            } else {
              upscaleStatus = '<span style="color: rgba(255,255,255,0.2);">-</span>';
            }
            let trackingDisplay = '';
            if (item.tracking_name && item.tracking_name !== '-') {
              trackingDisplay = `<span style="color: #ffb86c; font-weight: 600; margin-right: 6px;">${item.tracking_name}</span> <span style="font-size: 0.75rem; color: rgba(255,255,255,0.4);">(รอบที่ ${item.run_num})</span>`;
            } else {
              trackingDisplay = `<span style="color: rgba(255,255,255,0.5);">รอบที่ ${item.run_num}</span>`;
            }
            
            return `<tr style="border-bottom: 1px solid rgba(255,255,255,0.05); transition: background 0.2s;" onmouseenter="this.style.background='rgba(255,255,255,0.02)'" onmouseleave="this.style.background='transparent'">
              <td style="padding: 8px 12px; color: rgba(255,255,255,0.7);">${trackingDisplay}</td>
              <td style="padding: 8px 12px;">${orientStr}</td>
            </tr>`;
          }).join('');
        }
      };

      // Set initial count and render
      document.getElementById('flow_stats_total').textContent = res.all_scenes ? res.all_scenes.length : 0;
      renderFilteredTable('all');
      
      // Wire up filter click events
      const bindFilterBadge = (badgeId, mode) => {
        const el = document.getElementById(badgeId);
        if (el && !el.dataset.handlerAttached) {
          el.dataset.handlerAttached = 'true';
          el.addEventListener('click', () => {
            renderFilteredTable(mode);
          });
        }
      };
      
      bindFilterBadge('badge_filter_all', 'all');
      bindFilterBadge('badge_filter_created', 'created');
      bindFilterBadge('badge_filter_upscaled', 'upscaled');
      bindFilterBadge('badge_filter_remaining', 'remaining');
      bindFilterBadge('badge_filter_pending', 'pending');
      
      statsDiv.style.display = 'block';
    }
  } catch (err) {
    console.error('Failed to fetch project stats:', err);
  }
}

function calculateFlowKitPaths() {
  const lakornPath = document.getElementById('cfg_flow_lakorn_path')?.value.trim() || '';
  const ton = document.getElementById('cfg_flow_lakorn_ton')?.value.trim() || '';
  const ep = document.getElementById('cfg_flow_lakorn_ep')?.value.trim() || '';
  
  const lblStoryboard = document.getElementById('lbl_resolved_storyboard_path');
  const lblPrompt = document.getElementById('lbl_resolved_prompt_path');
  
  if (!lakornPath || !ton || !ep) {
    if (lblStoryboard) lblStoryboard.textContent = '--';
    if (lblPrompt) lblPrompt.textContent = '--';
    return;
  }
  
  const cleanBase = lakornPath.endsWith('/') ? lakornPath : lakornPath + '/';
  
  let epFolder = ep;
  const epNum = parseInt(ep, 10);
  if (!isNaN(epNum)) {
    epFolder = `EP${epNum.toString().padStart(2, '0')}`;
  } else if (!ep.toLowerCase().startsWith('ep')) {
    epFolder = `EP${ep}`;
  } else {
    epFolder = ep.toUpperCase();
  }
  
  const sbPath = `${cleanBase}${ton}/6 - Storyboards/${epFolder}`;
  const prPath = `${cleanBase}${ton}/4 - Animation Prompt/${epFolder}`;
  
  if (lblStoryboard) lblStoryboard.textContent = sbPath;
  if (lblPrompt) lblPrompt.textContent = prPath;
}

function updateSelectAllButtonText() {
  const btn = document.getElementById('toggleAllFlowKitScenesBtn');
  if (!btn) return;
  if (flowScannedPairs.length === 0) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'block';
  const allChecked = flowScannedPairs.every(p => p.checked !== false);
  btn.textContent = allChecked ? 'Deselect All' : 'Select All';
}

window.renderScannedPairs = renderScannedPairs;

function renderScannedPairs() {
  const section = document.getElementById('scannedPairsSection');
  const container = document.getElementById('scannedPairsContainer');
  if (!container) return;
  
  container.innerHTML = '';
  
  if (flowScannedPairs.length === 0) {
    if (section) section.style.display = 'none';
    updateSelectAllButtonText();
    renderSafetyResolutionSection();
    return;
  }
  
  if (section) section.style.display = 'block';
  updateSelectAllButtonText();
  
  // Determine if we are in prompt-only (no image) mode
  const isPromptOnly = flowScannedPairs.every(p => !p.image_path);
  
  if (isPromptOnly) {
    // Create table element wrapper
    const tableWrapper = document.createElement('div');
    tableWrapper.style.overflowX = 'auto';
    tableWrapper.style.width = '100%';
    tableWrapper.style.background = 'rgba(0, 0, 0, 0.2)';
    tableWrapper.style.borderRadius = '10px';
    tableWrapper.style.border = '1px solid rgba(255, 255, 255, 0.08)';
    
    const table = document.createElement('table');
    table.style.width = '100%';
    table.style.borderCollapse = 'collapse';
    table.style.color = '#fff';
    table.style.fontSize = '0.85rem';
    table.style.textAlign = 'left';
    
    // Table Header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.style.background = 'rgba(255, 255, 255, 0.05)';
    
    const headers = [
      { text: 'Select', width: '20%', align: 'center' },
      { text: 'Source/File', width: '80%' }
    ];
    
    headers.forEach(h => {
      const th = document.createElement('th');
      th.style.padding = '4px 8px';
      th.style.borderBottom = '2px solid rgba(255,255,255,0.15)';
      th.style.fontWeight = 'bold';
      th.style.color = '#8da6ff';
      if (h.width) th.style.width = h.width;
      if (h.align) th.style.textAlign = h.align;
      th.textContent = h.text;
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);
    
    // Table Body
    const tbody = document.createElement('tbody');
    
    flowScannedPairs.forEach((pair) => {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid rgba(255,255,255,0.06)';
      tr.style.background = 'rgba(255,255,255,0.01)';
      tr.style.transition = 'background 0.2s';
      tr.addEventListener('mouseenter', () => {
        tr.style.background = 'rgba(255,255,255,0.04)';
      });
      tr.addEventListener('mouseleave', () => {
        tr.style.background = 'rgba(255,255,255,0.01)';
      });
      
      // 1. Checkbox
      const tdCheck = document.createElement('td');
      tdCheck.style.padding = '4px 8px';
      tdCheck.style.textAlign = 'center';
      
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = pair.checked !== false;
      checkbox.style.width = '18px';
      checkbox.style.height = '18px';
      checkbox.style.cursor = 'pointer';
      checkbox.style.accentColor = '#10b981';
      checkbox.addEventListener('change', (e) => {
        pair.checked = e.target.checked;
        updateSelectAllButtonText();
      });
      tdCheck.appendChild(checkbox);
      tr.appendChild(tdCheck);
      
      // 2. Source/File name + Status Badge
      const tdSource = document.createElement('td');
      tdSource.style.padding = '4px 8px';
      tdSource.style.color = 'rgba(255,255,255,0.7)';
      tdSource.style.fontSize = '0.8rem';
      tdSource.style.wordBreak = 'break-all';
      
      let statusHtml = '';
      if (pair.status === 'PROCESSING') {
        statusHtml = ' <span style="display: inline-block; padding: 2px 6px; font-size: 0.7rem; border-radius: 4px; background: rgba(59,130,246,0.3); color: #60a5fa; margin-left: 6px;">⏳ กำลังสร้าง...</span>';
      } else if (pair.status === 'COMPLETED') {
        statusHtml = ' <span style="display: inline-block; padding: 2px 6px; font-size: 0.7rem; border-radius: 4px; background: rgba(16,185,129,0.3); color: #34d399; margin-left: 6px;">✅ เสร็จแล้ว</span>';
      } else if (pair.status === 'FAILED') {
        const isBlock = /safety|unsafe|content filter|policy|violat/i.test(pair.error_message || '');
        const lbl = isBlock ? '🚫 ติดบล็อกความปลอดภัย' : '❌ ล้มเหลว';
        statusHtml = ` <span title="${pair.error_message || ''}" style="display: inline-block; padding: 2px 6px; font-size: 0.7rem; border-radius: 4px; background: rgba(239,68,68,0.3); color: #f87171; margin-left: 6px; cursor: help;">${lbl}</span>`;
      }
      tdSource.innerHTML = `<span>${pair.image_name || pair.prompt_name || 'Manual Scene'}</span>${statusHtml}`;
      tr.appendChild(tdSource);
      
      tbody.appendChild(tr);
    });
    
    table.appendChild(tbody);
    tableWrapper.appendChild(table);
    container.appendChild(tableWrapper);
  } else {
    // Render as a 9-column grid with images and names underneath
    const gridContainer = document.createElement('div');
    gridContainer.style.display = 'grid';
    gridContainer.style.gridTemplateColumns = 'repeat(9, 1fr)';
    gridContainer.style.gap = '0px'; // No margin/gap between cells
    gridContainer.style.width = '100%';
    gridContainer.style.background = 'rgba(0, 0, 0, 0.2)';
    gridContainer.style.borderRadius = '10px';
    gridContainer.style.border = '1px solid rgba(255, 255, 255, 0.08)';
    gridContainer.style.padding = '4px';
    gridContainer.style.boxSizing = 'border-box';
    
    flowScannedPairs.forEach((pair) => {
      const cell = document.createElement('div');
      cell.style.position = 'relative';
      cell.style.display = 'flex';
      cell.style.flexDirection = 'column';
      cell.style.alignItems = 'center';
      cell.style.padding = '8px'; // padding inside the cell
      cell.style.margin = '0px'; // no margin between cells
      cell.style.boxSizing = 'border-box';
      cell.style.transition = 'background 0.2s, opacity 0.2s';
      cell.style.cursor = 'pointer';
      cell.style.borderRadius = '8px';
      
      // Checkbox
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = pair.checked !== false;
      checkbox.style.position = 'absolute';
      checkbox.style.top = '12px';
      checkbox.style.left = '12px';
      checkbox.style.width = '18px';
      checkbox.style.height = '18px';
      checkbox.style.cursor = 'pointer';
      checkbox.style.accentColor = '#10b981';
      checkbox.style.zIndex = '2';
      checkbox.style.margin = '0';
      
      cell.style.opacity = checkbox.checked ? '1' : '0.4';
      
      checkbox.addEventListener('change', (e) => {
        pair.checked = e.target.checked;
        cell.style.opacity = pair.checked ? '1' : '0.4';
        updateSelectAllButtonText();
      });
      
      cell.appendChild(checkbox);
      
      // Image Wrapper
      const imgWrapper = document.createElement('div');
      imgWrapper.style.width = '100%';
      imgWrapper.style.aspectRatio = '9/16';
      imgWrapper.style.background = 'rgba(0,0,0,0.4)';
      imgWrapper.style.borderRadius = '6px';
      imgWrapper.style.overflow = 'hidden';
      imgWrapper.style.border = '1px solid rgba(255,255,255,0.1)';
      imgWrapper.style.position = 'relative';
      imgWrapper.style.boxSizing = 'border-box';
      
      if (pair.image_path) {
        const img = document.createElement('img');
        img.src = `/api/utils/serve-image?path=${encodeURIComponent(pair.image_path)}`;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';
        img.style.display = 'block';
        imgWrapper.appendChild(img);
      } else {
        const placeholder = document.createElement('div');
        placeholder.style.fontSize = '0.7rem';
        placeholder.style.color = 'rgba(255,255,255,0.4)';
        placeholder.style.textAlign = 'center';
        placeholder.style.height = '100%';
        placeholder.style.display = 'flex';
        placeholder.style.alignItems = 'center';
        placeholder.style.justifyContent = 'center';
        placeholder.textContent = 'No Image';
        imgWrapper.appendChild(placeholder);
      }
      
      // Real-time Status Badge
      if (pair.status) {
        const badge = document.createElement('div');
        badge.style.position = 'absolute';
        badge.style.bottom = '4px';
        badge.style.left = '4px';
        badge.style.right = '4px';
        badge.style.padding = '3px 4px';
        badge.style.fontSize = '0.68rem';
        badge.style.fontWeight = 'bold';
        badge.style.borderRadius = '4px';
        badge.style.textAlign = 'center';
        badge.style.zIndex = '3';
        badge.style.whiteSpace = 'nowrap';
        badge.style.overflow = 'hidden';
        badge.style.textOverflow = 'ellipsis';
        badge.style.boxShadow = '0 2px 6px rgba(0,0,0,0.5)';
        
        if (pair.status === 'PROCESSING') {
          badge.style.background = 'rgba(37, 99, 235, 0.92)';
          badge.style.color = '#fff';
          badge.textContent = '⏳ กำลังสร้าง...';
        } else if (pair.status === 'COMPLETED') {
          badge.style.background = 'rgba(16, 185, 129, 0.92)';
          badge.style.color = '#fff';
          badge.textContent = '✅ เสร็จแล้ว';
        } else if (pair.status === 'FAILED') {
          const isBlock = /safety|unsafe|content filter|policy|violat/i.test(pair.error_message || '');
          badge.style.background = 'rgba(239, 68, 68, 0.95)';
          badge.style.color = '#fff';
          badge.textContent = isBlock ? '🚫 ติดบล็อก' : '❌ ล้มเหลว';
          badge.title = pair.error_message || 'เกิดข้อผิดพลาด';
        }
        imgWrapper.appendChild(badge);
      }
      
      cell.appendChild(imgWrapper);
      
      // Filename text
      const nameLabel = document.createElement('div');
      nameLabel.style.marginTop = '6px';
      nameLabel.style.fontSize = '0.75rem';
      nameLabel.style.color = 'rgba(255, 255, 255, 0.7)';
      nameLabel.style.textAlign = 'center';
      nameLabel.style.width = '100%';
      nameLabel.style.whiteSpace = 'nowrap';
      nameLabel.style.overflow = 'hidden';
      nameLabel.style.textOverflow = 'ellipsis';
      nameLabel.textContent = pair.image_name || pair.prompt_name || 'Manual Scene';
      
      cell.appendChild(nameLabel);
      
      // Hover background highlighting
      cell.addEventListener('mouseenter', () => {
        cell.style.background = 'rgba(255, 255, 255, 0.05)';
      });
      cell.addEventListener('mouseleave', () => {
        cell.style.background = 'transparent';
      });
      
      // Toggle checked state on cell click
      cell.addEventListener('click', (e) => {
        if (e.target !== checkbox) {
          checkbox.checked = !checkbox.checked;
          pair.checked = checkbox.checked;
          cell.style.opacity = pair.checked ? '1' : '0.4';
          updateSelectAllButtonText();
        }
      });
      
      gridContainer.appendChild(cell);
    });
    
    container.appendChild(gridContainer);
  }
  renderSafetyResolutionSection();
}


// ─── Flow Kit AI Safety & Policy Prompt Resolution ──────────

function renderSafetyResolutionSection() {
  const card = document.getElementById('flow_safety_resolver_card');
  const tbody = document.getElementById('safetyProblemsTbody');
  const badge = document.getElementById('safetyProblemCountBadge');
  if (!card || !tbody) return;

  // Filter scenes that failed
  const problemScenes = (flowScannedPairs || []).filter(p => p.status === 'FAILED');

  if (badge) {
    badge.textContent = `${problemScenes.length} ฉากที่ติดปัญหา`;
    if (problemScenes.length > 0) {
      badge.style.background = 'rgba(239, 68, 68, 0.2)';
      badge.style.color = '#f87171';
      badge.style.borderColor = 'rgba(239, 68, 68, 0.4)';
    } else {
      badge.style.background = 'rgba(16, 185, 129, 0.15)';
      badge.style.color = '#10b981';
      badge.style.borderColor = 'rgba(16, 185, 129, 0.3)';
    }
  }

  if (problemScenes.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="padding: 24px 16px; text-align: center; color: rgba(255,255,255,0.5);">
          🎉 ขณะนี้ไม่มีฉากที่ติดปัญหาความปลอดภัยหรือบุคคลที่ 3 (เมื่อสั่งสร้างแล้วมีฉากที่ไม่ผ่าน ระบบจะรวบรวมมาแสดงที่นี่)
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = '';
  problemScenes.forEach((pair, idx) => {
    const orderNum = pair.order || pair.index || idx + 1;
    const sceneName = pair.image_name || pair.prompt_name || `ฉาก ${orderNum}`;
    const err = pair.error_message || 'ติดขัดการประมวลผล';
    const isBlock = /safety|unsafe|content filter|policy|violat|third[- ]?party|copyright|person|celebrity/i.test(err);
    const isNotFound = /as29s failed: \[5\]|not found/i.test(err);

    let reasonBadge = '';
    if (isBlock) {
      reasonBadge = `<div style="display: inline-block; padding: 3px 8px; border-radius: 4px; background: rgba(239, 68, 68, 0.25); color: #f87171; font-weight: 600; font-size: 0.78rem; border: 1px solid rgba(239, 68, 68, 0.4); margin-bottom: 4px;">🚫 ติดบล็อกความปลอดภัย / นโยบาย</div><div style="font-size: 0.75rem; color: #fca5a5; line-height: 1.3;">${escapeHtml(err)}</div>`;
    } else if (isNotFound) {
      reasonBadge = `<div style="display: inline-block; padding: 3px 8px; border-radius: 4px; background: rgba(245, 158, 11, 0.25); color: #fbbf24; font-weight: 600; font-size: 0.78rem; border: 1px solid rgba(245, 158, 11, 0.4); margin-bottom: 4px;">⚠️ ถูกยกเลิกโดย Flow (ตรวจพบลักษณะต้องห้าม)</div><div style="font-size: 0.75rem; color: #fde68a; line-height: 1.3;">${escapeHtml(err)}</div>`;
    } else {
      reasonBadge = `<div style="display: inline-block; padding: 3px 8px; border-radius: 4px; background: rgba(239, 68, 68, 0.2); color: #ef4444; font-weight: 600; font-size: 0.78rem; margin-bottom: 4px;">❌ ล้มเหลว</div><div style="font-size: 0.75rem; color: #fca5a5; line-height: 1.3;">${escapeHtml(err)}</div>`;
    }

    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid rgba(255,255,255,0.06)';
    tr.style.background = idx % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'rgba(255,255,255,0.03)';

    const initialFixedPrompt = pair.fixed_prompt || pair.prompt_content || '';

    tr.innerHTML = `
      <td style="padding: 10px 12px; text-align: center; font-weight: bold; color: #f1f5f9; vertical-align: top;">
        ${orderNum}
      </td>
      <td style="padding: 10px 12px; vertical-align: top;">
        <div style="font-weight: 600; color: #cbd5e1; word-break: break-all;">${escapeHtml(sceneName)}</div>
        ${pair.image_path ? `<div style="font-size: 0.72rem; color: rgba(255,255,255,0.4); margin-top: 4px; word-break: break-all;">${escapeHtml(pair.image_path)}</div>` : ''}
      </td>
      <td style="padding: 10px 12px; vertical-align: top;">
        ${reasonBadge}
      </td>
      <td style="padding: 10px 12px; vertical-align: top;">
        <div style="font-size: 0.82rem; color: rgba(255,255,255,0.8); line-height: 1.4; max-height: 120px; overflow-y: auto; background: rgba(0,0,0,0.25); padding: 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.06); white-space: pre-wrap;">${escapeHtml(pair.original_prompt || pair.prompt_content || '')}</div>
      </td>
      <td style="padding: 10px 12px; vertical-align: top;">
        <textarea 
          class="fixed-prompt-textarea" 
          data-scene-id="${pair.scene_id || ''}" 
          data-order="${orderNum}"
          style="width: 100%; min-height: 90px; max-height: 160px; font-size: 0.82rem; line-height: 1.4; border-radius: 6px; background: rgba(0,0,0,0.4); border: 1px solid rgba(168, 85, 247, 0.4); color: #f3e8ff; padding: 8px; box-sizing: border-box; resize: vertical;"
          placeholder="ข้อความ Prompt ที่ปรับแก้โดย AI จะแสดงที่นี่ (สามารถแก้ไขได้เอง)"
        >${escapeHtml(initialFixedPrompt)}</textarea>
      </td>
    `;

    const ta = tr.querySelector('.fixed-prompt-textarea');
    if (ta) {
      ta.addEventListener('input', (e) => {
        pair.fixed_prompt = e.target.value;
        pair.prompt_content = e.target.value;
      });
    }

    tbody.appendChild(tr);
  });
}

let flowGeminiKeyInitialized = false;
async function initFlowGeminiKey() {
  if (flowGeminiKeyInitialized) return;
  flowGeminiKeyInitialized = true;

  // Load saved key from server
  try {
    const res = await jsonFetch('/api/batch-uploader/get-gemini-key');
    if (res && res.raw_key) {
      const input = document.getElementById('flowGeminiApiKey');
      if (input && !input.value) {
        input.value = res.raw_key;
      }
      const st = document.getElementById('flowGeminiKeyStatus');
      if (st) {
        st.innerHTML = '<span style="color: #10b981; font-weight: 500;">✓ มี Key ที่บันทึกไว้</span>';
      }
    }
  } catch (err) {
    console.warn('Failed to load saved Gemini key:', err);
  }

  // Toggle visibility
  document.getElementById('btnToggleFlowGeminiKeyVisibility')?.addEventListener('click', () => {
    const input = document.getElementById('flowGeminiApiKey');
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  // Save Key
  document.getElementById('btnSaveFlowGeminiKey')?.addEventListener('click', async () => {
    const key = document.getElementById('flowGeminiApiKey')?.value.trim();
    const st = document.getElementById('flowGeminiKeyStatus');
    if (!key) {
      if (st) st.innerHTML = '<span style="color: #f87171;">กรุณากรอก Key</span>';
      return;
    }
    try {
      if (st) st.innerHTML = '<span style="color: #8da6ff;">กำลังบันทึก...</span>';
      await jsonFetch('/api/batch-uploader/save-gemini-key', {
        method: 'POST',
        body: JSON.stringify({ api_key: key })
      });
      if (st) st.innerHTML = '<span style="color: #10b981; font-weight: 600;">💾 บันทึกสำเร็จ ✅</span>';
    } catch (e) {
      if (st) st.innerHTML = `<span style="color: #f87171;">บันทึกล้มเหลว: ${e.message || e}</span>`;
    }
  });

  // Test Key
  document.getElementById('btnTestFlowGeminiKey')?.addEventListener('click', async () => {
    const key = document.getElementById('flowGeminiApiKey')?.value.trim();
    const st = document.getElementById('flowGeminiKeyStatus');
    if (!key) {
      if (st) st.innerHTML = '<span style="color: #f87171;">กรุณากรอก Key ก่อนทดสอบ</span>';
      return;
    }
    try {
      if (st) st.innerHTML = '<span style="color: #38bdf8;">กำลังทดสอบการเชื่อมต่อ...</span>';
      const data = await jsonFetch('/api/test-provider', {
        method: 'POST',
        body: JSON.stringify({ provider: 'gemini', api_key: key })
      });
      if (data && data.ok) {
        if (st) st.innerHTML = '<span style="color: #10b981; font-weight: bold;">⚡ เชื่อมต่อ Gemini สำเร็จ (200 OK) ✅</span>';
      } else {
        if (st) st.innerHTML = `<span style="color: #f87171;">เชื่อมต่อไม่สำเร็จ (${data?.status_code || 'Error'})</span>`;
      }
    } catch (e) {
      if (st) st.innerHTML = `<span style="color: #f87171;">เชื่อมต่อไม่สำเร็จ: ${e.message || e}</span>`;
    }
  });

  // AI Rewrite button
  document.getElementById('btnFixAllPromptsGemini')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnFixAllPromptsGemini');
    const msg = document.getElementById('safetyResolverMsg');
    const keyInput = document.getElementById('flowGeminiApiKey');
    let apiKey = keyInput ? keyInput.value.trim() : '';
    if (!apiKey) {
      try {
        const keyRes = await jsonFetch('/api/batch-uploader/get-gemini-key');
        if (keyRes && keyRes.raw_key) {
          apiKey = keyRes.raw_key.trim();
          if (keyInput) keyInput.value = apiKey;
        }
      } catch (_) {}
    }

    const problemScenes = (flowScannedPairs || []).filter(p => (p.status || '').toUpperCase() === 'FAILED' || (p.status || '').toUpperCase() === 'ERROR');
    if (problemScenes.length === 0) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg';
        msg.style.color = '#10b981';
        msg.textContent = 'ไม่มีฉากที่ติดปัญหาที่ต้องปรับแก้';
      }
      return;
    }

    if (!apiKey) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f87171';
        msg.textContent = 'กรุณากรอกและบันทึก Gemini API Key ก่อนใช้งาน AI ปรับแก้ Prompt';
      }
      keyInput?.focus();
      return;
    }

    const origBtnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ กำลังส่งให้ Gemini AI ปรับแก้ Prompt...</span>';
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg';
      msg.style.color = '#d8b4fe';
      msg.textContent = `กำลังวิเคราะห์และปรับแก้ ${problemScenes.length} ฉากด้วย Gemini AI (gemini-3.6-flash)...`;
    }

    try {
      const payload = {
        gemini_api_key: apiKey,
        model: 'gemini-3.6-flash',
        items: problemScenes.map((p, idx) => {
          const orderNum = p.order || p.index || idx + 1;
          const ta = document.querySelector(`.fixed-prompt-textarea[data-order="${orderNum}"]`)
            || (p.scene_id ? document.querySelector(`.fixed-prompt-textarea[data-scene-id="${p.scene_id}"]`) : null);
          const currentPrompt = (ta && ta.value.trim()) || p.original_prompt || p.prompt_content || '';
          return {
            scene_id: p.scene_id || null,
            order: orderNum,
            prompt: currentPrompt,
            error_message: p.error_message || '',
            image_name: p.image_name || null,
            image_path: p.image_path || null,
            prompt_path: p.prompt_path || null
          };
        }),
        save_to_disk: true
      };

      const res = await jsonFetch('/api/batch-uploader/fix-prompts-gemini', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res && res.fixed_items) {
        let successCount = 0;
        res.fixed_items.forEach(item => {
          const pair = flowScannedPairs.find(p => (p.order || p.index) === item.order || (item.scene_id && p.scene_id === item.scene_id));
          if (pair) {
            if (!pair.original_prompt) {
              pair.original_prompt = pair.prompt_content;
            }
            if (item.status === 'SUCCESS' && item.fixed_prompt) {
              pair.fixed_prompt = item.fixed_prompt;
              pair.prompt_content = item.fixed_prompt;
              successCount++;
            }
          }
        });

        // Re-render to display the updated prompts and preserved original prompts
        renderScannedPairs();

        // Highlight updated textareas with an emerald glow
        res.fixed_items.forEach(item => {
          if (item.status === 'SUCCESS') {
            const newTa = document.querySelector(`.fixed-prompt-textarea[data-order="${item.order}"]`)
              || (item.scene_id ? document.querySelector(`.fixed-prompt-textarea[data-scene-id="${item.scene_id}"]`) : null);
            if (newTa) {
              newTa.style.borderColor = '#10b981';
              newTa.style.boxShadow = '0 0 12px rgba(16, 185, 129, 0.5)';
              setTimeout(() => {
                newTa.style.borderColor = 'rgba(168, 85, 247, 0.4)';
                newTa.style.boxShadow = 'none';
              }, 3500);
            }
          }
        });

        if (successCount === 0) {
          const firstErr = res.fixed_items.find(i => i.status !== 'SUCCESS')?.status || 'ไม่สามารถปรับแก้ได้';
          if (msg) {
            msg.style.display = 'block';
            msg.className = 'msg error';
            msg.style.color = '#f87171';
            msg.textContent = `❌ ไม่สามารถปรับแก้ Prompt ได้: ${firstErr}`;
          }
          playFlowAlertSound('error');
        } else {
          if (msg) {
            msg.style.display = 'block';
            msg.className = 'msg';
            msg.style.color = '#10b981';
            msg.textContent = `✨ ปรับแก้ Prompt สำเร็จเรียบร้อยแล้ว (${successCount}/${res.fixed_items.length} ฉาก) ตรวจสอบและกด "สั่งสร้างวิดีโอใหม่บน Flow" ได้ทันที`;
          }
          playFlowAlertSound('success');
        }
      } else {
        throw new Error('ไม่ได้รับผลลัพธ์จาก Gemini AI');
      }
    } catch (err) {
      console.error('Error fixing prompts with Gemini:', err);
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f87171';
        msg.textContent = `เกิดข้อผิดพลาดในการปรับแก้: ${err.message || err}`;
      }
      playFlowAlertSound('error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  });

  // Retry Fixed Scenes on Flow button
  document.getElementById('btnRetryFixedScenesFlow')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnRetryFixedScenesFlow');
    const msg = document.getElementById('safetyResolverMsg');

    const problemScenes = (flowScannedPairs || []).filter(p => p.status === 'FAILED');
    if (problemScenes.length === 0) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg';
        msg.style.color = '#10b981';
        msg.textContent = 'ไม่มีฉากที่ติดปัญหาที่ต้องสั่งสร้างใหม่';
      }
      return;
    }

    // Update flowScannedPairs with latest text from textareas
    problemScenes.forEach(p => {
      const orderNum = p.order || p.index;
      const ta = document.querySelector(`.fixed-prompt-textarea[data-order="${orderNum}"]`)
        || (p.scene_id ? document.querySelector(`.fixed-prompt-textarea[data-scene-id="${p.scene_id}"]`) : null);
      if (ta && ta.value.trim()) {
        p.prompt_content = ta.value.trim();
      }
      p.status = 'PENDING';
      p.error_message = '';
      p.checked = true;
    });

    const hasImages = flowScannedPairs.some(p => Boolean(p.image_path));
    let projectId = '';
    let orientation = 'VERTICAL';
    let videoModel = null;
    let outputCount = 1;
    let durationSeconds = hasImages ? 5 : 10;
    let upscaleResolution = 'NONE';
    let delayMin = 10.0;
    let delayMax = 20.0;

    if (hasImages) {
      projectId = document.getElementById('cfg_flow_project_dropdown')?.value;
      orientation = document.getElementById('cfg_flow_orientation')?.value || 'VERTICAL';
      videoModel = document.getElementById('cfg_flow_video_model')?.value || null;
      outputCount = parseInt(document.getElementById('cfg_flow_output_count')?.value, 10) || 1;
      upscaleResolution = document.getElementById('cfg_flow_upscale_auto')?.value || 'NONE';
      delayMin = parseFloat(document.getElementById('cfg_flowkit_worker_delay_min')?.value) || 10.0;
      delayMax = parseFloat(document.getElementById('cfg_flowkit_worker_delay_max')?.value) || 20.0;
    } else {
      projectId = document.getElementById('cfg_flow_po_project_dropdown')?.value || document.getElementById('cfg_flow_project_dropdown')?.value;
      orientation = document.getElementById('cfg_flow_po_orientation')?.value || 'VERTICAL';
      videoModel = document.getElementById('cfg_flow_po_video_model')?.value || null;
      outputCount = parseInt(document.getElementById('cfg_flow_po_output_count')?.value, 10) || 1;
      upscaleResolution = document.getElementById('cfg_flow_po_upscale_auto')?.value || 'NONE';
      delayMin = parseFloat(document.getElementById('cfg_flow_po_worker_delay_min')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_min')?.value) || 10.0;
      delayMax = parseFloat(document.getElementById('cfg_flow_po_worker_delay_max')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_max')?.value) || 20.0;
    }

    if (!projectId) {
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f87171';
        msg.textContent = 'กรุณาเลือกโปรเจกต์ Google Flow ด้านบนก่อนสั่งสร้างใหม่';
      }
      return;
    }

    const origBtnHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>🚀 กำลังส่งฉากที่แก้ไขเข้าคิว Flow...</span>';

    const videoConsole = document.getElementById('videoConsole');
    const logToConsole = (text, type = 'info') => {
      if (!videoConsole) return;
      const div = document.createElement('div');
      div.className = `console-line ${type}`;
      div.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
      videoConsole.appendChild(div);
      videoConsole.scrollTop = videoConsole.scrollHeight;
    };

    logToConsole(`Retrying ${problemScenes.length} fixed safety scenes on Project ID: ${projectId}...`, 'info');

    try {
      const payload = {
        project_id: projectId,
        orientation: orientation,
        pairs: problemScenes.map(p => ({
          image_path: p.image_path || null,
          prompt_path: p.prompt_path || null,
          prompt_content: p.prompt_content
        })),
        video_model: videoModel,
        output_count: outputCount,
        duration_seconds: durationSeconds,
        upscale_resolution: upscaleResolution,
        delay_min: delayMin,
        delay_max: delayMax
      };

      const res = await jsonFetch('/api/batch-uploader/process', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res && res.results) {
        res.results.forEach((r, idx) => {
          const matchedPair = problemScenes[idx];
          if (matchedPair) {
            matchedPair.scene_id = r.scene_id;
            matchedPair.status = r.status === 'QUEUED' ? 'PENDING' : 'FAILED';
            if (r.error) matchedPair.error_message = r.error;
          }
        });

        renderScannedPairs();
        renderSafetyResolutionSection();

        if (msg) {
          msg.style.display = 'block';
          msg.className = 'msg';
          msg.style.color = '#10b981';
          msg.textContent = `🚀 ส่งคำขอสร้างใหม่สำเร็จ ${problemScenes.length} ฉาก (กำลังประมวลผลในเบื้องหลัง)`;
        }

        if (res.video_id) {
          if (flowBatchRunningInterval) clearInterval(flowBatchRunningInterval);
          const batchBtn = hasImages
            ? document.getElementById('btnProcessFlowKitBatch')
            : document.getElementById('btnProcessFlowKitBatchPO');
          if (batchBtn) {
            setFlowBatchButtonRunning(batchBtn, true, '🚀 Start Batch Upload', 'linear-gradient(135deg, #10b981, #059669)');
          }

          // Open Live Batch Monitor modal for problemScenes only
          openFlowLiveStatusModal(problemScenes, res.video_id);

          const loggedStatusKeys = new Set();
          flowBatchRunningInterval = setInterval(async () => {
            try {
              const statusRes = await jsonFetch(`/api/requests/batch-status?video_id=${res.video_id}`);
              if (!statusRes) return;

              if (statusRes.items && Array.isArray(statusRes.items)) {
                let statusChanged = false;
                statusRes.items.forEach(item => {
                  const pair = flowScannedPairs.find(p => p.scene_id === item.scene_id);
                  const pScene = problemScenes.find(p => p.scene_id === item.scene_id);
                  [pair, pScene].forEach(target => {
                    if (!target) return;
                    if (item.retry_count !== undefined) target.retry_count = item.retry_count;
                    if (item.prompt_content) target.prompt_content = item.prompt_content;
                  });
                  if (pair && (pair.status !== item.status || pair.error_message !== item.error_message || pair.retry_count !== item.retry_count)) {
                    pair.status = item.status;
                    pair.error_message = item.error_message;
                    pair.retry_count = item.retry_count || 0;
                    if (pScene) {
                      pScene.status = item.status;
                      pScene.error_message = item.error_message;
                      pScene.retry_count = item.retry_count || 0;
                    }
                    statusChanged = true;

                    const sceneTitle = pair.image_name || pair.prompt_name || `ฉาก ${pair.order || ''}`;
                    const logKey = `${item.id}_${item.status}_${item.retry_count || 0}`;
                    if (!loggedStatusKeys.has(logKey)) {
                      loggedStatusKeys.add(logKey);
                      if (item.status === 'PROCESSING') {
                        if (item.retry_count === 1) {
                          logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 1/2: ${sceneTitle}...`, 'warning');
                        } else if (item.retry_count === 2) {
                          logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 2/2: ${sceneTitle}...`, 'warning');
                        } else {
                          logToConsole(`⏳ กำลังสร้างวิดีโอ (Retry): ${sceneTitle}...`, 'info');
                        }
                      } else if (item.status === 'COMPLETED') {
                        logToConsole(`✅ สำเร็จ (Retry): ${sceneTitle} สร้างวิดีโอเรียบร้อย`, 'success');
                      } else if (item.status === 'FAILED') {
                        const err = item.error_message || 'ติดขัดการประมวลผล';
                        const isBlock = /safety|unsafe|content filter|policy|violat/i.test(err);
                        const label = isBlock ? '🚫 ติดบล็อกความปลอดภัย' : '❌ ล้มเหลว';
                        logToConsole(`${label} (Retry): ${sceneTitle} - ${err}`, 'error');
                        playFlowAlertSound('error');
                        showFlowDesktopNotification(`⚠️ แจ้งเตือน: ${sceneTitle} ${label}`, err);
                      }
                    }
                  }
                });
                if (statusChanged) {
                  renderScannedPairs();
                  renderSafetyResolutionSection();
                }
              }

              // Update Live Modal & Floating Pill for problemScenes
              updateFlowLiveStatusModal(statusRes, problemScenes);

              const allFinished = problemScenes.every(p => p.status === 'COMPLETED' || p.status === 'FAILED');
              const isBatchDone = Boolean(
                statusRes.done ||
                allFinished ||
                (statusRes.total > 0 && (statusRes.completed + statusRes.failed) >= statusRes.total)
              );
              if (isBatchDone) {
                if (flowBatchRunningInterval) {
                  clearInterval(flowBatchRunningInterval);
                  flowBatchRunningInterval = null;
                }
                resetAllFlowBatchButtons();
                updateFlowLiveFloatingPill(false);
                renderScannedPairs();
                renderSafetyResolutionSection();
                if (statusRes.all_succeeded) {
                  playFlowAlertSound('success');
                  showFlowDesktopNotification('🎉 Flow Kit Retry Success', 'สร้างวิดีโอรอบแก้เสร็จสมบูรณ์ครบทุกฉากแล้ว');
                } else {
                  playFlowAlertSound('error');
                }
                showFlowLiveCompletedModal(statusRes, problemScenes);
              }
            } catch (pErr) {
              console.error('Error polling retry batch status:', pErr);
            }
          }, 3000);
        }
      }
    } catch (err) {
      console.error('Error retrying fixed scenes:', err);
      if (msg) {
        msg.style.display = 'block';
        msg.className = 'msg error';
        msg.style.color = '#f87171';
        msg.textContent = `ส่งคำขอสร้างใหม่ล้มเหลว: ${err.message || err}`;
      }
      playFlowAlertSound('error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml;
    }
  });
}


// ─── Download Project Videos Event Listeners ─────────────────

document.getElementById('btnConfirmDownloadAll')?.addEventListener('click', async () => {
  const genMode = document.getElementById('cfg_video_gen_mode')?.value;
  let project = '';
  if (genMode === 'flow_kit_prompt_only') {
    project = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  } else {
    project = document.getElementById('cfg_flow_project_dropdown')?.value;
  }
  
  const upscale = document.getElementById('cfg_download_upscale')?.value || 'NONE';
  const msg = document.getElementById('downloadModalMsg');
  const btn = document.getElementById('btnConfirmDownloadAll');
  
  if (!project) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'กรุณาเลือกโปรเจกต์ก่อนดาวน์โหลด';
    }
    return;
  }
  
  if (msg) {
    msg.style.display = 'block';
    msg.className = 'msg info';
    msg.style.color = '#38bdf8';
    msg.textContent = 'กำลังเตรียมรวบรวมวิดีโอเพื่อดาวน์โหลด กรุณารอสักครู่...';
  }
  if (btn) btn.disabled = true;
  
  try {
    const response = await fetch('/api/batch-uploader/download-all', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        project_id: project,
        upscale_resolution: upscale
      })
    });
    
    if (!response.ok) {
      let errDetail = 'เกิดข้อผิดพลาดในการดาวน์โหลด';
      try {
        const errData = await response.json();
        errDetail = errData.detail || errDetail;
      } catch(e) {}
      throw new Error(errDetail);
    }
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    const disposition = response.headers.get('content-disposition');
    let filename = `${project}_videos.zip`;
    if (disposition && disposition.indexOf('attachment') !== -1) {
      const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
      const matches = filenameRegex.exec(disposition);
      if (matches != null && matches[1]) {
        filename = matches[1].replace(/['"]/g, '');
      }
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    
    const downloadSource = response.headers.get('X-Download-Source');
    let sourceDetail = '';
    if (downloadSource === 'google-flow') {
      sourceDetail = ' (ดึงข้อมูลล่าสุดจาก Google Flow ผ่าน Extension)';
      showToast('ดาวน์โหลดวิดีโอสำเร็จ (ดึงข้อมูลล่าสุดจาก Google Flow)', 'success');
    } else if (downloadSource === 'local-db') {
      sourceDetail = ' (ใช้ประวัติเก่าในเครื่องสำรอง - Fallback)';
      showToast('ดาวน์โหลดวิดีโอสำเร็จ (ใช้ประวัติเครื่องสำรอง - Fallback)', 'warning');
    }
    
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg success';
      msg.style.color = '#48bb78';
      msg.textContent = 'ดาวน์โหลดสำเร็จแล้ว!' + sourceDetail;
    }
    
    setTimeout(() => {
      if (msg) msg.style.display = 'none';
    }, 4000);
    
  } catch (err) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = err.message || 'ดาวน์โหลดไม่สำเร็จ';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
});

document.getElementById('btnTriggerProjectUpscale')?.addEventListener('click', async () => {
  const genMode = document.getElementById('cfg_video_gen_mode')?.value;
  let project = '';
  if (genMode === 'flow_kit_prompt_only') {
    project = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  } else {
    project = document.getElementById('cfg_flow_project_dropdown')?.value;
  }
  
  const upscale = document.getElementById('cfg_download_upscale')?.value || 'NONE';
  const msg = document.getElementById('downloadModalMsg');
  const btn = document.getElementById('btnTriggerProjectUpscale');
  
  if (!project) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'กรุณาเลือกโปรเจกต์ก่อนส่งทำ Upscale';
    }
    return;
  }
  
  if (upscale === 'NONE') {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'กรุณาเลือกความละเอียดในการ Upscale (1080P หรือ 4K) ก่อนดำเนินการ';
    }
    return;
  }
  
  if (msg) {
    msg.style.display = 'block';
    msg.className = 'msg info';
    msg.style.color = '#38bdf8';
    msg.textContent = 'กำลังดึงข้อมูลและเตรียมคิวส่งทำ Upscale ฉากที่เหลือ กรุณารอสักครู่...';
  }
  if (btn) btn.disabled = true;
  
  try {
    const response = await fetch('/api/batch-uploader/upscale-project', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        project_id: project,
        upscale_resolution: upscale
      })
    });
    
    if (!response.ok) {
      let errDetail = 'เกิดข้อผิดพลาดในการส่งทำ Upscale';
      try {
        const errData = await response.json();
        errDetail = errData.detail || errDetail;
      } catch(e) {}
      throw new Error(errDetail);
    }
    
    const data = await response.json();
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg success';
      msg.style.color = '#48bb78';
      
      let detailText = `ส่งคำขอทำ Upscale สำเร็จ! เพิ่มเข้าคิวงานใหม่ทั้งหมด ${data.queued_count} งาน`;
      if (data.queued_scenes && data.queued_scenes.length > 0) {
        detailText += '\n\nฉากที่ส่งเข้าคิว:';
        data.queued_scenes.forEach(sc => {
          detailText += `\n- ฉากที่ ${sc.display_order} (${sc.orientation}): ${sc.prompt}`;
        });
      }
      
      msg.textContent = detailText;
      msg.style.whiteSpace = 'pre-wrap';
      msg.style.textAlign = 'left';
      msg.style.fontFamily = 'monospace';
      msg.style.fontSize = '0.8rem';
      
      showToast(`ส่งทำ Upscale สำเร็จ ${data.queued_count} ฉาก`, 'success');
      await updateProjectStats();
    }
    
  } catch (err) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = err.message || 'ส่งทำ Upscale ไม่สำเร็จ';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
});

// ─── Flow Kit Prompt-Only Mode Listeners ───────────────────────────
document.getElementById('browseFlowPOPromptsPathBtn')?.addEventListener('click', async () => {
  try {
    const res = await jsonFetch('/api/batch-uploader/browse-folder', { method: 'POST' });
    if (res && res.path) {
      const input = document.getElementById('cfg_flow_po_prompts_path');
      if (input) {
        input.value = res.path;
        input.dispatchEvent(new Event('input'));
      }
      localStorage.setItem('flowkit_po_default_prompts_path', res.path);
      saveVideoPrompts(true);
    }
  } catch (err) {
    console.error('Failed to browse PO prompts folder:', err);
  }
});

document.getElementById('setFlowPOPromptsPathDefaultBtn')?.addEventListener('click', () => {
  const val = document.getElementById('cfg_flow_po_prompts_path')?.value.trim();
  if (val) {
    localStorage.setItem('flowkit_po_default_prompts_path', val);
    showToast('บันทึกโฟลเดอร์พรอพต์เริ่มต้นเรียบร้อยแล้ว', 'success');
  } else {
    showToast('กรุณากรอกหรือเลือกโฟลเดอร์พรอพต์ก่อนบันทึกค่าเริ่มต้น', 'error');
  }
});

document.getElementById('setFlowPOProjectDefaultBtn')?.addEventListener('click', () => {
  const val = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  if (val) {
    localStorage.setItem('flowkit_default_project_id', val);
    const mainDd = document.getElementById('cfg_flow_project_dropdown');
    if (mainDd) mainDd.value = val;
    showToast('บันทึกโปรเจกต์เริ่มต้นเรียบร้อยแล้ว', 'success');
  }
});

async function handleCreateFlowProject(targetSelectId) {
  const name = prompt('กรอกชื่อโปรเจกต์ใหม่ที่ต้องการสร้างบน Google Flow:');
  if (!name || !name.trim()) return;
  
  try {
    showToast('กำลังสร้างโปรเจกต์ใหม่บน Google Flow...', 'info');
    const res = await jsonFetch('/api/batch-uploader/create-project', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim() })
    });
    
    if (res && res.project_id) {
      showToast(`สร้างโปรเจกต์ "${res.name}" สำเร็จ!`, 'success');
      localStorage.setItem('flowkit_default_project_id', res.project_id);
      await loadFlowKitProjects();
      const sel = document.getElementById(targetSelectId);
      if (sel) sel.value = res.project_id;
      const otherId = targetSelectId === 'cfg_flow_project_dropdown' ? 'cfg_flow_po_project_dropdown' : 'cfg_flow_project_dropdown';
      const otherSel = document.getElementById(otherId);
      if (otherSel) otherSel.value = res.project_id;
      saveVideoPrompts(true);
    }
  } catch (err) {
    console.error('Failed to create flow project:', err);
    showToast(`เกิดข้อผิดพลาด: ${err.message || err}`, 'error');
  }
}

document.getElementById('createFlowProjectBtn')?.addEventListener('click', () => {
  handleCreateFlowProject('cfg_flow_project_dropdown');
});

document.getElementById('createFlowPOProjectBtn')?.addEventListener('click', () => {
  handleCreateFlowProject('cfg_flow_po_project_dropdown');
});

document.getElementById('btnScanFlowKitPO')?.addEventListener('click', async () => {
  const prPath = document.getElementById('cfg_flow_po_prompts_path')?.value.trim();
  
  const msg = document.getElementById('flowKitPOMsg');
  const videoConsole = document.getElementById('videoConsole');
  if (videoConsole) {
    videoConsole.innerHTML = '<div class="console-line system">Verifying files and scanning prompts...</div>';
  }
  const logToConsole = (text, type = 'info') => {
    if (!videoConsole) return;
    const div = document.createElement('div');
    div.className = `console-line ${type}`;
    div.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
    videoConsole.appendChild(div);
    videoConsole.scrollTop = videoConsole.scrollHeight;
  };

  if (msg) {
    msg.style.display = 'block';
    msg.className = 'msg';
    msg.style.color = '#8da6ff';
    msg.textContent = 'กำลังสแกนและตรวจสอบไฟล์พรอพต์...';
  }
  
  if (!prPath) {
    if (msg) {
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'กรุณาเลือกโฟลเดอร์เก็บพรอพต์ก่อนทำการสแกน';
    }
    logToConsole('Scan error: Prompts folder path is empty.', 'error');
    return;
  }
  
  try {
    logToConsole(`Scanning directory: ${prPath}...`);
    const res = await jsonFetch('/api/batch-uploader/scan', {
      method: 'POST',
      body: JSON.stringify({
        images_dir: "",
        prompts_dir: prPath
      })
    });
    
    if (res && res.pairs) {
      flowScannedPairs = res.pairs;
      renderScannedPairs();
      
      const sect = document.getElementById('scannedPairsSection');
      if (sect) sect.style.display = 'block';
      
      const total = res.pairs.length;
      res.pairs.forEach((p, idx) => {
        logToConsole(`[${idx + 1}/${total}] Verified file: ${p.prompt_name || `Prompt ${idx + 1}`}`, 'info');
      });

      if (msg) {
        msg.className = 'msg';
        msg.style.color = '#10b981';
        msg.textContent = `สแกนสำเร็จ พบทั้งหมด ${total} ไฟล์ (ดึงข้อมูลครบ ${total}/${total} ไฟล์)`;
      }
      logToConsole(`Scan completed: Verified and loaded ${total}/${total} prompt files successfully.`, 'success');
    } else {
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = 'ไม่พบข้อมูลจากการสแกน';
      }
      logToConsole('Scan completed: No prompt files found.', 'error');
    }
  } catch (err) {
    console.error(err);
    if (msg) {
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = `สแกนล้มเหลว: ${err.message || err}`;
    }
    logToConsole(`Scan failed: ${err.message || err}`, 'error');
  }
});

document.getElementById('btnProcessFlowKitBatchPO')?.addEventListener('click', async () => {
  const btn = document.getElementById('btnProcessFlowKitBatchPO');
  const msg = document.getElementById('flowKitPOMsg');

  // Handle Force Stop if clicked while already running
  if (btn && btn.dataset.state === 'running') {
    await triggerFlowKitForceStop({ showConfirm: true });
    return;
  }

  const project = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  const orientation = document.getElementById('cfg_flow_po_orientation')?.value;
  const videoModel = document.getElementById('cfg_flow_po_video_model')?.value || null;
  const outputCount = parseInt(document.getElementById('cfg_flow_po_output_count')?.value, 10) || 1;
  const durationSeconds = 10;
  const upscaleResolution = document.getElementById('cfg_flow_po_upscale_auto')?.value || 'NONE';
  
  if (!project) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'กรุณาเลือกโปรเจกต์ Google Flow ก่อนเริ่มสร้าง';
    }
    return;
  }
  
  const validPairs = flowScannedPairs.filter(p => p.checked !== false && p.prompt_content.trim());
  if (validPairs.length === 0) {
    if (msg) {
      msg.style.display = 'block';
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = 'ไม่มีฉากที่เลือกและมีข้อความพรอพต์ในการส่งเจเนอเรท';
    }
    return;
  }
  
  if (msg) {
    msg.style.display = 'block';
    msg.style.color = '#8da6ff';
    msg.textContent = 'กำลังส่งคำขอไปยังคิว Flow Kit...';
  }

  const projectSelectPO = document.getElementById('cfg_flow_po_project_dropdown');
  const projectNamePO = projectSelectPO?.selectedOptions?.[0]?.textContent || project;
  const delayMinPO = parseFloat(document.getElementById('cfg_flow_po_worker_delay_min')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_min')?.value) || 10.0;
  const delayMaxPO = parseFloat(document.getElementById('cfg_flow_po_worker_delay_max')?.value) || parseFloat(document.getElementById('cfg_flowkit_worker_delay_max')?.value) || 20.0;

  showFlowBatchSubmittingModal({
    projectName: projectNamePO,
    totalScenes: validPairs.length,
    videoModel,
    orientation,
    outputCount,
    durationSeconds,
    upscaleResolution,
    delayMin: delayMinPO,
    delayMax: delayMaxPO,
    mode: 'prompt_only'
  });
  
  const videoConsole = document.getElementById('videoConsole');
  if (videoConsole) {
    videoConsole.innerHTML = '<div class="console-line system">Starting Flow Kit Batch Generation...</div>';
  }
  
  const logToConsole = (text, type = 'info') => {
    if (!videoConsole) return;
    const div = document.createElement('div');
    div.className = `console-line ${type}`;
    div.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
    videoConsole.appendChild(div);
    videoConsole.scrollTop = videoConsole.scrollHeight;
  };
  
  try {
    const payload = {
      project_id: project,
      orientation: orientation,
      pairs: validPairs.map(p => ({
        image_path: null,
        prompt_path: p.prompt_path || null,
        prompt_content: p.prompt_content
      })),
      video_model: videoModel,
      output_count: outputCount,
      duration_seconds: durationSeconds,
      upscale_resolution: upscaleResolution,
      delay_min: delayMinPO,
      delay_max: delayMaxPO
    };
    
    logToConsole(`Submitting prompt-only batch of ${validPairs.length} scenes to Project ID: ${project}...`);
    
    const res = await jsonFetch('/api/batch-uploader/process', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    if (res && res.video_id) {
      logToConsole(`Batch submitted successfully! Video Container ID: ${res.video_id}`, 'success');
      if (res.results && Array.isArray(res.results)) {
        res.results.forEach((r, idx) => {
          const matchedPair = validPairs[idx] || flowScannedPairs[idx];
          if (matchedPair) {
            matchedPair.scene_id = r.scene_id;
            matchedPair.status = r.status === 'QUEUED' ? 'PENDING' : 'FAILED';
            if (r.error) matchedPair.error_message = r.error;
          }
        });
        renderScannedPairs();
      }
      if (msg) {
        msg.className = 'msg';
        msg.style.color = '#10b981';
        msg.textContent = `เริ่มเจเนอเรทวิดีโอแบบกลุ่มสำเร็จ (Video ID: ${res.video_id})`;
      }
      setFlowBatchButtonRunning(btn, true, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
      
      // Open central Live Batch Monitor modal for validPairs only
      openFlowLiveStatusModal(validPairs, res.video_id);

      if (flowBatchPORunningInterval) clearInterval(flowBatchPORunningInterval);
      const loggedStatusKeysPO = new Set();
      flowBatchPORunningInterval = setInterval(async () => {
        try {
          const statusRes = await jsonFetch(`/api/requests/batch-status?video_id=${res.video_id || ''}`);
          if (!statusRes) return;

          // Real-time per-scene monitoring and alerting
          if (statusRes.items && Array.isArray(statusRes.items)) {
            let statusChanged = false;
            statusRes.items.forEach(item => {
              const pair = flowScannedPairs.find(p => p.scene_id === item.scene_id);
              const validPair = validPairs.find(p => p.scene_id === item.scene_id);
              [pair, validPair].forEach(target => {
                if (!target) return;
                if (item.retry_count !== undefined) target.retry_count = item.retry_count;
                if (item.prompt_content) target.prompt_content = item.prompt_content;
              });
              if (pair && (pair.status !== item.status || pair.error_message !== item.error_message || pair.retry_count !== item.retry_count)) {
                pair.status = item.status;
                pair.error_message = item.error_message;
                pair.retry_count = item.retry_count || 0;
                if (validPair) {
                  validPair.status = item.status;
                  validPair.error_message = item.error_message;
                  validPair.retry_count = item.retry_count || 0;
                }
                statusChanged = true;
                
                const sceneTitle = pair.prompt_name || `ฉาก ${pair.order || ''}`;
                const logKey = `${item.id}_${item.status}_${item.retry_count || 0}`;
                if (!loggedStatusKeysPO.has(logKey)) {
                  loggedStatusKeysPO.add(logKey);
                  if (item.status === 'PROCESSING') {
                    if (item.retry_count === 1) {
                      logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 1/2: ${sceneTitle}...`, 'warning');
                    } else if (item.retry_count === 2) {
                      logToConsole(`🔄 กำลังลองซ้ำครั้งที่ 2/2: ${sceneTitle}...`, 'warning');
                    } else {
                      logToConsole(`⏳ กำลังสร้างวิดีโอ: ${sceneTitle}...`, 'info');
                    }
                  } else if (item.status === 'COMPLETED') {
                    logToConsole(`✅ สำเร็จ: ${sceneTitle} สร้างวิดีโอเรียบร้อย`, 'success');
                  } else if (item.status === 'FAILED') {
                    const err = item.error_message || 'ติดขัดการประมวลผล';
                    const isBlock = /safety|unsafe|content filter|policy|violat/i.test(err);
                    const label = isBlock ? '🚫 ติดบล็อกความปลอดภัย' : '❌ ล้มเหลว';
                    logToConsole(`${label}: ${sceneTitle} - ${err}`, 'error');
                    playFlowAlertSound('error');
                    showFlowDesktopNotification(`⚠️ แจ้งเตือน: ${sceneTitle} ${label}`, err);
                  }
                }
              }
            });
            if (statusChanged) {
              renderScannedPairs();
              renderSafetyResolutionSection();
            }
          }

          // Update Live Modal & Floating Pill for validPairs
          updateFlowLiveStatusModal(statusRes, validPairs);

          // Check if batch is completed
          const allPairsFinished = validPairs.length > 0 &&
            validPairs.every(vp => vp.status === 'COMPLETED' || vp.status === 'FAILED');
          const isBatchDone = Boolean(
            statusRes.done ||
            allPairsFinished ||
            (statusRes.total > 0 && (statusRes.completed + statusRes.failed) >= statusRes.total)
          );

          if (isBatchDone) {
            if (flowBatchPORunningInterval) {
              clearInterval(flowBatchPORunningInterval);
              flowBatchPORunningInterval = null;
            }
            resetAllFlowBatchButtons();
            updateFlowLiveFloatingPill(false);
            renderScannedPairs();
            renderSafetyResolutionSection();
            
            if (msg) {
              if (statusRes.all_succeeded) {
                msg.className = 'msg';
                msg.style.color = '#10b981';
                msg.textContent = `🎉 เจเนอเรทเสร็จสมบูรณ์ทุกฉากแล้ว (${statusRes.completed}/${statusRes.total} ฉาก) ✅`;
                playFlowAlertSound('success');
                showFlowDesktopNotification('🎉 Flow Kit Success', 'สร้างวิดีโอเสร็จสมบูรณ์ครบทุกฉากแล้ว');
              } else {
                const failText = `⚠️ ประมวลผลเสร็จสิ้น: สำเร็จ ${statusRes.completed} ฉาก, ติดบล็อก/ล้มเหลว ${statusRes.failed} ฉาก (ตรวจสอบรายละเอียดในคอนโซลด้านล่าง)`;
                msg.className = 'msg error';
                msg.style.color = '#ef4444';
                msg.textContent = failText;
                playFlowAlertSound('error');
              }
            }
            showFlowLiveCompletedModal(statusRes, validPairs);
          }
        } catch (pErr) {
          console.error('Error during PO batch status polling:', pErr);
        }
      }, 3000);
    } else {
      setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatchPO') || btn, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
      logToConsole(`Batch submission failed: ${res?.error || 'Unknown error'}`, 'error');
      showFlowBatchErrorModal(`ส่งคำขอล้มเหลว: ${res?.error || 'ส่งเจเนอเรทล้มเหลว'}`);
      if (msg) {
        msg.className = 'msg error';
        msg.style.color = '#f56565';
        msg.textContent = `เกิดข้อผิดพลาด: ${res?.error || 'ส่งเจเนอเรทล้มเหลว'}`;
      }
    }
  } catch (err) {
    console.error(err);
    logToConsole(`Error submitting batch: ${err.message || err}`, 'error');
    setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatchPO') || btn, false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
    showFlowBatchErrorModal(`ส่งคำขอล้มเหลว: ${err.message || err}`);
    if (msg) {
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = `เกิดข้อผิดพลาด: ${err.message || err}`;
    }
  }
});

document.getElementById('btnCancelFlowKitBatchPO')?.addEventListener('click', async () => {
  if (!confirm('คุณต้องการยกเลิกงานที่ค้างในคิวทั้งหมดและหยุดการพยายามยิงซ้ำ (Retry) หรือไม่?')) {
    return;
  }
  const msg = document.getElementById('flowKitPOMsg');
  if (msg) {
    msg.style.display = 'block';
    msg.className = 'msg';
    msg.style.color = '#fff';
    msg.textContent = 'กำลังทำการยกเลิก...';
  }
  try {
    const res = await jsonFetch('/api/requests/cancel-all', { method: 'POST' });
    if (res && res.ok) {
      logToConsole(`ยกเลิกงานในคิวทั้งหมดสำเร็จ (ยกเลิกไป ${res.cancelled_count} งาน)`);
      if (msg) {
        msg.className = 'msg';
        msg.style.color = '#10b981';
        msg.textContent = `ยกเลิกงานทั้งหมดเรียบร้อยแล้ว (จำนวน ${res.cancelled_count} งาน)`;
      }
    } else {
      throw new Error('ไม่สามารถยกเลิกได้');
    }
  } catch (err) {
    console.error(err);
    logToConsole(`Error cancelling batch: ${err.message || err}`, 'error');
    if (msg) {
      msg.className = 'msg error';
      msg.style.color = '#f56565';
      msg.textContent = `เกิดข้อผิดพลาด: ${err.message || err}`;
    }
  }
  setFlowBatchButtonRunning(document.getElementById('btnProcessFlowKitBatchPO'), false, '🚀 Start Batch Upload', 'linear-gradient(135deg, #a855f7, #7e22ce)');
  if (flowBatchPORunningInterval) {
    clearInterval(flowBatchPORunningInterval);
    flowBatchPORunningInterval = null;
  }
  updateProjectStats();
});

document.getElementById('cfg_flow_project_dropdown')?.addEventListener('change', (e) => {
  const val = e.target.value;
  localStorage.setItem('flowkit_default_project_id', val);
  const other = document.getElementById('cfg_flow_po_project_dropdown');
  if (other) other.value = val;
  updateProjectStats();
});
document.getElementById('cfg_flow_po_project_dropdown')?.addEventListener('change', (e) => {
  const val = e.target.value;
  localStorage.setItem('flowkit_default_project_id', val);
  const other = document.getElementById('cfg_flow_project_dropdown');
  if (other) other.value = val;
  updateProjectStats();
});
document.getElementById('cfg_video_gen_mode')?.addEventListener('change', updateProjectStats);

// Clear pending scenes button click handler
document.getElementById('btnClearPendingScenes')?.addEventListener('click', async () => {
  const genMode = document.getElementById('cfg_video_gen_mode')?.value;
  let projectId = '';
  if (genMode === 'flow_kit_prompt_only') {
    projectId = document.getElementById('cfg_flow_po_project_dropdown')?.value;
  } else {
    projectId = document.getElementById('cfg_flow_project_dropdown')?.value;
  }
  if (!projectId) {
    alert('กรุณาเลือกโปรเจกต์ก่อนทำการล้างรายการ');
    return;
  }
  if (!confirm('คุณแน่ใจหรือไม่ที่จะล้างรายการฉากที่ยังไม่ได้สร้างทั้งหมดออกจากโปรเจกต์นี้?')) {
    return;
  }
  
  const btn = document.getElementById('btnClearPendingScenes');
  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ กำลังล้าง...';
    }
    const res = await jsonFetch('/api/batch-uploader/clear-pending', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId })
    });
    alert(`ล้างรายการฉากที่ยังไม่ได้สร้างสำเร็จ: ลบไปทั้งหมด ${res.deleted_count} ฉาก`);
    await updateProjectStats();
  } catch (err) {
    console.error('Failed to clear pending scenes:', err);
    alert('เกิดข้อผิดพลาดในการล้างรายการ: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🗑️ ล้างรายการที่ยังไม่ได้สร้าง';
    }
  }
});

// Generate pending scenes button click handler
document.getElementById('btnGeneratePendingScenes')?.addEventListener('click', async () => {
  const genMode = document.getElementById('cfg_video_gen_mode')?.value;
  let projectId = '';
  let orientation = 'VERTICAL';
  let videoModel = '';
  let outputCount = 1;
  
  if (genMode === 'flow_kit_prompt_only') {
    projectId = document.getElementById('cfg_flow_po_project_dropdown')?.value;
    orientation = document.getElementById('cfg_flow_po_orientation')?.value || 'VERTICAL';
    videoModel = document.getElementById('cfg_flow_po_video_model')?.value;
    outputCount = parseInt(document.getElementById('cfg_flow_po_output_count')?.value || '1');
  } else {
    projectId = document.getElementById('cfg_flow_project_dropdown')?.value;
    orientation = document.getElementById('cfg_flow_orientation')?.value || 'VERTICAL';
    videoModel = document.getElementById('cfg_flow_video_model')?.value;
    outputCount = parseInt(document.getElementById('cfg_flow_output_count')?.value || '1');
  }
  
  if (!projectId) {
    alert('กรุณาเลือกโปรเจกต์ก่อนทำการเจเนอเรท');
    return;
  }
  
  if (!confirm(`คุณแน่ใจหรือไม่ที่จะเริ่มสร้างใหม่เฉพาะฉากที่ยังสร้างไม่สำเร็จของทิศทาง ${orientation}?`)) {
    return;
  }
  
  const btn = document.getElementById('btnGeneratePendingScenes');
  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ กำลังส่งงาน...';
    }
    const res = await jsonFetch('/api/batch-uploader/generate-pending', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        orientation: orientation,
        video_model: videoModel,
        output_count: outputCount
      })
    });
    alert(`เริ่มคิวเจเนอเรทฉากที่ยังไม่ได้สร้างสำเร็จ: คิวเข้าทั้งหมด ${res.queued_count} ฉาก (ลำดับฉาก: ${res.queued_scenes.join(', ') || 'ไม่มี'})`);
    await updateProjectStats();
  } catch (err) {
    console.error('Failed to generate pending scenes:', err);
    alert('เกิดข้อผิดพลาดในการเจเนอเรทฉาก: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ เจเนอเรทรายการที่ยังไม่ได้สร้าง';
    }
  }
});


document.addEventListener('DOMContentLoaded', () => {
  // --- Dynamic Color Preset & Light/Dark Theme Switching System ---
  const htmlRoot = document.documentElement;
  const themeModeToggle = document.getElementById('themeModeToggle');
  const colorDots = document.querySelectorAll('.color-dot');
  
  const toggleTheme = () => {
    const currentTheme = htmlRoot.getAttribute('data-theme') || 'dark';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    htmlRoot.setAttribute('data-theme', newTheme);
    localStorage.setItem('flowkit_theme', newTheme);
    
    const icon = themeModeToggle?.querySelector('.mode-icon');
    const text = themeModeToggle?.querySelector('.mode-text');
    if (icon) icon.textContent = newTheme === 'dark' ? '🌙' : '☀️';
    if (text) text.textContent = newTheme === 'dark' ? 'Dark Mode' : 'Light Mode';
  };
  
  if (themeModeToggle) {
    themeModeToggle.addEventListener('click', toggleTheme);
  }
  
  const savedTheme = localStorage.getItem('flowkit_theme') || 'dark';
  htmlRoot.setAttribute('data-theme', savedTheme);
  if (themeModeToggle) {
    const icon = themeModeToggle.querySelector('.mode-icon');
    const text = themeModeToggle.querySelector('.mode-text');
    if (icon) icon.textContent = savedTheme === 'dark' ? '🌙' : '☀️';
    if (text) text.textContent = savedTheme === 'dark' ? 'Dark Mode' : 'Light Mode';
  }

  const colorPresets = {
    cobalt: {
      primary: '#7f5cff', primaryRgb: '127, 92, 255',
      secondary: '#3aa0ff', secondaryRgb: '58, 160, 255'
    },
    emerald: {
      primary: '#10b981', primaryRgb: '16, 185, 129',
      secondary: '#06b6d4', secondaryRgb: '6, 182, 212'
    },
    amethyst: {
      primary: '#a855f7', primaryRgb: '168, 85, 247',
      secondary: '#ec4899', secondaryRgb: '236, 72, 153'
    },
    sunset: {
      primary: '#f59e0b', primaryRgb: '245, 158, 11',
      secondary: '#ef4444', secondaryRgb: '239, 68, 68'
    }
  };

  const applyColorPreset = (presetName) => {
    const preset = colorPresets[presetName];
    if (!preset) return;
    
    htmlRoot.style.setProperty('--primary-color', preset.primary);
    htmlRoot.style.setProperty('--primary-rgb', preset.primaryRgb);
    htmlRoot.style.setProperty('--secondary-color', preset.secondary);
    htmlRoot.style.setProperty('--secondary-rgb', preset.secondaryRgb);
    
    colorDots.forEach(dot => {
      if (dot.getAttribute('data-color') === presetName) {
        dot.classList.add('active');
      } else {
        dot.classList.remove('active');
      }
    });
    
    localStorage.setItem('flowkit_color_preset', presetName);
  };

  colorDots.forEach(dot => {
    dot.addEventListener('click', () => {
      const color = dot.getAttribute('data-color');
      applyColorPreset(color);
    });
  });

  const savedPreset = localStorage.getItem('flowkit_color_preset') || 'cobalt';
  applyColorPreset(savedPreset);

  // --- Sidebar Collapse Toggling ---
  const sidebar = document.querySelector('.sidebar');
  const toggleSidebarBtn = document.getElementById('toggleSidebarBtn');
  
  const toggleSidebar = () => {
    if (!sidebar || !toggleSidebarBtn) return;
    const isCollapsed = sidebar.classList.toggle('collapsed');
    localStorage.setItem('flowkit_sidebar_collapsed', isCollapsed ? 'true' : 'false');
    toggleSidebarBtn.textContent = isCollapsed ? '▶' : '◀';
  };
  
  if (toggleSidebarBtn && sidebar) {
    toggleSidebarBtn.addEventListener('click', toggleSidebar);
    
    // Load persisted state
    const savedCollapsed = localStorage.getItem('flowkit_sidebar_collapsed');
    if (savedCollapsed === 'true') {
      sidebar.classList.add('collapsed');
      toggleSidebarBtn.textContent = '▶';
    }
  }
  
  loadFlowKitProjects();
});

// ==============================================================================
// Visual Element Picker & Inspector (Ctrl + F / Floating Button)
// ==============================================================================
function initVisualElementPicker() {
  let isInspectActive = false;
  let hoveredEl = null;
  let selectedEl = null;
  let targetInfo = null;

  // 1. Create Floating Trigger Button (Bottom-Right)
  const floatTrigger = document.createElement('button');
  floatTrigger.className = 'inspector-float-trigger';
  floatTrigger.setAttribute('data-inspector-ui', 'true');
  floatTrigger.setAttribute('title', 'คลิกเพื่อเปิดโหมดชี้จุดแก้ไขบนหน้าเว็บ (Shortcut: Option + F / Alt + F)');
  floatTrigger.innerHTML = `
    <span style="font-size: 1.15rem; line-height: 1;">📌</span>
    <span id="inspectorFloatBtnText">ชี้จุดสั่งแก้ (Option+F)</span>
  `;
  document.body.appendChild(floatTrigger);

  const floatBtnText = floatTrigger.querySelector('#inspectorFloatBtnText');

  // 2. Create Overlay Highlight Box
  const highlightBox = document.createElement('div');
  highlightBox.className = 'inspector-highlight-box';
  highlightBox.style.display = 'none';
  highlightBox.setAttribute('data-inspector-ui', 'true');

  const highlightBadge = document.createElement('div');
  highlightBadge.className = 'inspector-highlight-badge';
  highlightBadge.textContent = '';
  highlightBox.appendChild(highlightBadge);
  document.body.appendChild(highlightBox);

  // 3. Create Floating Status Banner (Top-Center)
  const banner = document.createElement('div');
  banner.className = 'inspector-banner';
  banner.style.display = 'none';
  banner.setAttribute('data-inspector-ui', 'true');
  banner.innerHTML = `
    <span style="font-size: 1.2rem;">🎯</span>
    <span><strong>โหมดชี้จุดแก้ไข:</strong> เลื่อนเมาส์ชี้และคลิก Element ที่ต้องการแก้ (ESC เพื่อยกเลิก)</span>
  `;
  document.body.appendChild(banner);

  // 4. Create Centered Modal Elements
  const modalBackdrop = document.createElement('div');
  modalBackdrop.className = 'inspector-modal-backdrop';
  modalBackdrop.style.display = 'none';
  modalBackdrop.setAttribute('data-inspector-ui', 'true');
  modalBackdrop.innerHTML = `
    <div class="inspector-modal-card">
      <div class="inspector-modal-header">
        <h3>🎯 ระบุจุดแก้ไข (Element Inspector)</h3>
        <button class="inspector-modal-close" id="inspectorModalCloseBtn">×</button>
      </div>
      <div class="inspector-info-row">
        <div class="inspector-info-label">📍 หน้าเว็บ / แท็บปัจจุบัน (Active Tab & URL):</div>
        <div class="inspector-info-val" id="inspectorInfoUrl">-</div>
      </div>
      <div class="inspector-info-row">
        <div class="inspector-info-label">🎯 CSS Selector / Element Path:</div>
        <div class="inspector-info-val" id="inspectorInfoSelector">-</div>
      </div>
      <div class="inspector-info-row" id="inspectorTextContentRow" style="display: none;">
        <div class="inspector-info-label">💬 ข้อความปัจจุบัน (Current Text):</div>
        <div class="inspector-info-val" id="inspectorInfoText" style="color: rgba(255,255,255,0.85);">-</div>
      </div>
      <div>
        <label style="font-size: 0.88rem; font-weight: 600; color: #38bdf8;">✍️ ข้อความที่อยากให้แก้ / สิ่งที่ต้องการปรับปรุง:</label>
        <textarea id="inspectorFeedbackText" class="inspector-textarea" placeholder="เช่น แก้คำนี้เป็น..., ปรับสีปุ่มเป็นสีส้ม, เพิ่ม validation ตรงนี้..."></textarea>
      </div>
      <div class="inspector-modal-actions">
        <button class="inspector-btn-cancel" id="inspectorCancelBtn">ยกเลิก</button>
        <button class="inspector-btn-copy" id="inspectorCopyBtn">
          <span>📋 คัดลอกลง Clipboard</span>
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(modalBackdrop);

  const infoUrlEl = modalBackdrop.querySelector('#inspectorInfoUrl');
  const infoSelectorEl = modalBackdrop.querySelector('#inspectorInfoSelector');
  const infoTextEl = modalBackdrop.querySelector('#inspectorInfoText');
  const textContentRow = modalBackdrop.querySelector('#inspectorTextContentRow');
  const feedbackInput = modalBackdrop.querySelector('#inspectorFeedbackText');
  const copyBtn = modalBackdrop.querySelector('#inspectorCopyBtn');
  const cancelBtn = modalBackdrop.querySelector('#inspectorCancelBtn');
  const closeBtn = modalBackdrop.querySelector('#inspectorModalCloseBtn');

  function calculateOptimalSelector(el) {
    if (!el || el === document.body || el === document.documentElement) return 'body';
    if (el.id) return `#${el.id}`;

    const path = [];
    let curr = el;
    while (curr && curr.nodeType === Node.ELEMENT_NODE && curr !== document.body) {
      let sel = curr.tagName.toLowerCase();
      if (curr.id) {
        sel = `#${curr.id}`;
        path.unshift(sel);
        break;
      } else {
        const classes = Array.from(curr.classList || [])
          .filter(c => !c.startsWith('inspector-') && c !== 'active' && c !== 'hidden')
          .slice(0, 2);
        if (classes.length > 0) {
          sel += '.' + classes.join('.');
        } else {
          let nth = 1;
          let sib = curr.previousElementSibling;
          while (sib) {
            if (sib.tagName === curr.tagName) nth++;
            sib = sib.previousElementSibling;
          }
          if (nth > 1) sel += `:nth-of-type(${nth})`;
        }
      }
      path.unshift(sel);
      curr = curr.parentElement;
    }
    return path.join(' > ');
  }

  function startInspect() {
    isInspectActive = true;
    banner.style.display = 'flex';
    floatTrigger.classList.add('active');
    if (floatBtnText) floatBtnText.textContent = 'กำลังชี้จุด... (ESC ปิด)';
    document.body.style.cursor = 'crosshair';
  }

  function stopInspect() {
    isInspectActive = false;
    banner.style.display = 'none';
    highlightBox.style.display = 'none';
    floatTrigger.classList.remove('active');
    if (floatBtnText) floatBtnText.textContent = 'ชี้จุดสั่งแก้ (Option+F)';
    document.body.style.cursor = '';
    hoveredEl = null;
  }

  function toggleInspect() {
    if (modalBackdrop.style.display === 'flex') {
      closeModal();
      return;
    }
    if (isInspectActive) {
      stopInspect();
    } else {
      startInspect();
    }
  }

  function updateHighlight(el) {
    if (!el) {
      highlightBox.style.display = 'none';
      return;
    }
    const rect = el.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;

    highlightBox.style.top = `${rect.top + scrollY}px`;
    highlightBox.style.left = `${rect.left + scrollX}px`;
    highlightBox.style.width = `${rect.width}px`;
    highlightBox.style.height = `${rect.height}px`;
    highlightBox.style.display = 'block';

    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const firstClass = el.classList.length > 0 ? `.${el.classList[0]}` : '';
    highlightBadge.innerHTML = `<span>&lt;${tag}${id}${id ? '' : firstClass}&gt;</span> <span style="opacity: 0.65; font-size: 10px;">${Math.round(rect.width)}×${Math.round(rect.height)}</span>`;
  }

  function openInspectorModal(el) {
    selectedEl = el;
    stopInspect();

    const activeViewTitle = document.getElementById('activeViewTitle')?.textContent || 'Current Tab';
    const activeTabBtn = document.querySelector('.sidebar-nav-btn.active .nav-text')?.textContent || '';
    const tabInfo = activeTabBtn ? `${activeTabBtn} (${activeViewTitle})` : activeViewTitle;
    const currentPath = window.location.pathname || '/';
    const fullLinkPath = `${window.location.origin}${currentPath}`;

    const selector = calculateOptimalSelector(el);
    const textSnippet = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 150);

    targetInfo = {
      tag: el.tagName.toLowerCase(),
      selector: selector,
      textSnippet: textSnippet,
      tabInfo: tabInfo,
      fullLinkPath: fullLinkPath
    };

    infoUrlEl.textContent = `${fullLinkPath} [แท็บ: ${tabInfo}]`;
    infoSelectorEl.textContent = selector;

    if (textSnippet) {
      infoTextEl.textContent = `"${textSnippet}"`;
      textContentRow.style.display = 'block';
    } else {
      textContentRow.style.display = 'none';
    }

    feedbackInput.value = '';
    modalBackdrop.style.display = 'flex';
    setTimeout(() => feedbackInput.focus(), 80);
  }

  function closeModal() {
    modalBackdrop.style.display = 'none';
    selectedEl = null;
    targetInfo = null;
  }

  function copyToClipboard() {
    if (!targetInfo) return;

    const userComment = feedbackInput.value.trim() || '(ไม่ได้ระบุข้อความเพิ่มเติม)';
    const promptText = `
<EDIT_REQUEST>
📍 Link Path: ${targetInfo.fullLinkPath}
📂 Tab: ${targetInfo.tabInfo}
🎯 Selector: \`${targetInfo.selector}\`
🏷️ Element: <${targetInfo.tag}>
${targetInfo.textSnippet ? `💬 ข้อความปัจจุบัน: "${targetInfo.textSnippet}"\n` : ''}
✍️ สิ่งที่อยากให้แก้:
${userComment}
</EDIT_REQUEST>
    `.trim();

    const fallbackCopy = (text) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
      } catch (e) {
        console.error('execCommand copy failed:', e);
      }
      ta.remove();
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(promptText)
        .then(() => onCopySuccess())
        .catch(() => {
          fallbackCopy(promptText);
          onCopySuccess();
        });
    } else {
      fallbackCopy(promptText);
      onCopySuccess();
    }
  }

  function onCopySuccess() {
    const origHTML = copyBtn.innerHTML;
    copyBtn.innerHTML = '<span>✅ คัดลอกสำเร็จแล้ว!</span>';
    copyBtn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
    copyBtn.style.color = '#fff';

    if (typeof showToast === 'function') {
      showToast('📋 คัดลอกข้อมูล Selector และรายละเอียดลง Clipboard เรียบร้อยแล้ว!', 'success');
    }

    setTimeout(() => {
      copyBtn.innerHTML = origHTML;
      copyBtn.style.background = '';
      copyBtn.style.color = '';
      closeModal();
    }, 1200);
  }

  // --- Event Listeners ---

  // Floating Button Click
  floatTrigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleInspect();
  });

  // Shortcut: Option + F (Alt + F)
  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'f' || e.key === 'F' || e.code === 'KeyF')) {
      e.preventDefault();
      e.stopPropagation();
      toggleInspect();
    } else if (e.key === 'Escape') {
      if (modalBackdrop.style.display === 'flex') {
        closeModal();
      } else if (isInspectActive) {
        stopInspect();
      }
    }
  }, true);

  // Mouse move / Hover
  document.addEventListener('mouseover', (e) => {
    if (!isInspectActive) return;
    if (e.target.closest('[data-inspector-ui="true"]')) return;
    hoveredEl = e.target;
    updateHighlight(hoveredEl);
  }, true);

  // Click on element
  document.addEventListener('click', (e) => {
    if (!isInspectActive) return;
    if (e.target.closest('[data-inspector-ui="true"]')) return;

    e.preventDefault();
    e.stopPropagation();
    openInspectorModal(e.target);
  }, true);

  // Modal controls
  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);
  copyBtn.addEventListener('click', copyToClipboard);

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });
}
window.initVisualElementPicker = initVisualElementPicker;

// ==============================================================================
// PROMPT REWRITER MODULE
// ==============================================================================
function initPromptRewriterModule() {
  let promptRewriterQueue = [];
  let isRewriting = false;

  const mainFolderInput = document.getElementById('cfg_rewriter_main_folder');
  const browseFolderBtn = document.getElementById('browseRewriterMainFolderBtn');
  const pasteFolderBtn = document.getElementById('pasteRewriterMainFolderBtn');
  const subfoldersInput = document.getElementById('cfg_rewriter_subfolders');
  const promptFilesInput = document.getElementById('cfg_rewriter_prompt_files');
  const subfoldersSummary = document.getElementById('rewriterSubfoldersSummary');
  const ruleViolence = document.getElementById('rewriterRuleViolence');
  const ruleThirdParty = document.getElementById('rewriterRuleThirdParty');
  const ruleAiCompliance = document.getElementById('rewriterRuleAiCompliance');
  const customInstructionInput = document.getElementById('cfg_rewriter_custom_instruction');
  const providerSelect = document.getElementById('cfg_rewriter_provider');
  const apiKeyInput = document.getElementById('cfg_rewriter_api_key');
  const backupCheckbox = document.getElementById('cfg_rewriter_make_backup');
  const scanBtn = document.getElementById('btnScanPromptRewriter');
  const selectAllBtn = document.getElementById('btnRewriterSelectAll');
  const deselectAllBtn = document.getElementById('btnRewriterDeselectAll');
  const queueList = document.getElementById('promptRewriterQueueList');
  const promptCountBadge = document.getElementById('rewriterPromptCountBadge');
  const queueCountBadge = document.getElementById('rewriterQueueCountBadge');
  const executeBtn = document.getElementById('btnExecutePromptRewriter');
  const progressContainer = document.getElementById('rewriterProgressContainer');
  const progressLabel = document.getElementById('rewriterProgressLabel');
  const progressPercent = document.getElementById('rewriterProgressPercent');
  const progressBar = document.getElementById('rewriterProgressBar');
  const diffContainer = document.getElementById('promptRewriterDiffContainer');
  const consoleBox = document.getElementById('promptRewriterConsole');
  const clearConsoleBtn = document.getElementById('clearRewriterConsoleBtn');

  // Load saved state
  try {
    if (mainFolderInput && localStorage.getItem('cfg_rewriter_main_folder')) {
      mainFolderInput.value = localStorage.getItem('cfg_rewriter_main_folder');
    }
    if (subfoldersInput && localStorage.getItem('cfg_rewriter_subfolders')) {
      subfoldersInput.value = localStorage.getItem('cfg_rewriter_subfolders');
    }
    if (promptFilesInput && localStorage.getItem('cfg_rewriter_prompt_files')) {
      promptFilesInput.value = localStorage.getItem('cfg_rewriter_prompt_files');
    }
    if (customInstructionInput && localStorage.getItem('cfg_rewriter_custom_instruction')) {
      customInstructionInput.value = localStorage.getItem('cfg_rewriter_custom_instruction');
    }
    if (providerSelect && localStorage.getItem('cfg_rewriter_provider')) {
      providerSelect.value = localStorage.getItem('cfg_rewriter_provider');
    }
    if (apiKeyInput && localStorage.getItem('cfg_rewriter_api_key')) {
      apiKeyInput.value = localStorage.getItem('cfg_rewriter_api_key');
    }
  } catch (e) {}

  function saveRewriterState() {
    try {
      if (mainFolderInput) localStorage.setItem('cfg_rewriter_main_folder', mainFolderInput.value.trim());
      if (subfoldersInput) localStorage.setItem('cfg_rewriter_subfolders', subfoldersInput.value.trim());
      if (promptFilesInput) localStorage.setItem('cfg_rewriter_prompt_files', promptFilesInput.value.trim());
      if (customInstructionInput) localStorage.setItem('cfg_rewriter_custom_instruction', customInstructionInput.value.trim());
      if (providerSelect) localStorage.setItem('cfg_rewriter_provider', providerSelect.value);
      if (apiKeyInput) localStorage.setItem('cfg_rewriter_api_key', apiKeyInput.value.trim());
    } catch (e) {}
  }

  function logRewriter(msg, type = 'info') {
    if (!consoleBox) return;
    const line = document.createElement('div');
    line.className = `console-line ${type}`;
    const timeStr = new Date().toLocaleTimeString();
    line.textContent = `[${timeStr}] ${msg}`;
    consoleBox.appendChild(line);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  }

  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared. Ready.</div>';
    });
  }

  // Browse folder handler
  window.handleBrowseRewriterFolder = async function() {
    const input = document.getElementById('cfg_rewriter_main_folder');
    try {
      let res = null;
      try {
        res = await jsonFetch('/api/batch-uploader/browse-folder', { method: 'POST' });
      } catch (e) {
        res = await jsonFetch('/api/browse-directory', { method: 'POST' });
      }
      if (res && res.path) {
        if (input) {
          input.value = res.path;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveRewriterState();
        updatePromptRewriterSummary();
        logRewriter(`📂 เลือกโฟลเดอร์: ${res.path}`, 'success');
        if (typeof showToast === 'function') showToast('เลือกโฟลเดอร์สำเร็จ!', 'success');
      }
    } catch (err) {
      logRewriter(`Browse folder error: ${err.message}`, 'error');
    }
  };

  if (browseFolderBtn) {
    browseFolderBtn.addEventListener('click', window.handleBrowseRewriterFolder);
  }

  // Paste folder handler
  window.handlePasteRewriterFolder = async function() {
    const input = document.getElementById('cfg_rewriter_main_folder');
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const cleanPath = text.trim();
        if (input) {
          input.value = cleanPath;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveRewriterState();
        updatePromptRewriterSummary();
        logRewriter(`📋 วางโฟลเดอร์จาก Clipboard: ${cleanPath}`, 'success');
        if (typeof showToast === 'function') showToast('วาง Path โฟลเดอร์สำเร็จ!', 'success');
      } else {
        alert('ไม่พบข้อความใน Clipboard (ใน Finder ให้เลือกโฟลเดอร์แล้วกด Cmd+Option+C เพื่อคัดลอก Path แล้วกดปุ่มนี้อีกครั้ง)');
      }
    } catch (err) {
      alert('ไม่สามารถอ่าน Clipboard ได้ กรุณากดอนุญาตหรือวางด้วยตนเอง');
    }
  };

  if (pasteFolderBtn) {
    pasteFolderBtn.addEventListener('click', window.handlePasteRewriterFolder);
  }

  // Debounced summary update
  let summaryTimer = null;
  async function updatePromptRewriterSummary() {
    if (!mainFolderInput || !subfoldersSummary) return;
    const folder = mainFolderInput.value.trim();
    if (!folder) {
      subfoldersSummary.style.display = 'none';
      return;
    }
    const sub = subfoldersInput ? subfoldersInput.value.trim() : '';
    const pf = promptFilesInput ? promptFilesInput.value.trim() : '';

    try {
      const res = await jsonFetch('/api/prompt-rewriter/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: folder,
          subfolders_str: sub,
          prompt_files_str: pf
        })
      });

      if (res.ok && res.total_folders > 0) {
        subfoldersSummary.style.display = 'block';
        const folderTags = res.folders.map(f => {
          let filesDetail = '';
          if (f.prompt_files && f.prompt_files.length > 0) {
            const shortFiles = f.prompt_files.map(fn => {
              const m = fn.match(/_(\d+)\.md$/i) || fn.match(/(\d+)\.md$/i);
              return m ? `_${m[1]}` : fn.replace(/\.md$/i, '');
            }).join(', ');
            filesDetail = ` <span style="color: #a78bfa; font-weight: normal;">(${shortFiles})</span>`;
          }
          return `<span style="display: inline-block; margin: 3px 5px 3px 0; padding: 2px 7px; background: rgba(58, 160, 255, 0.15); border: 1px solid rgba(58, 160, 255, 0.3); border-radius: 5px; color: #8da6ff;">[#${f.num || '-'}] <strong>${f.name}</strong>${filesDetail}</span>`;
        }).join('');

        subfoldersSummary.innerHTML = `
          <div style="color: #8da6ff; font-weight: bold; margin-bottom: 4px; display: flex; align-items: center; justify-content: space-between;">
            <span>📁 สรุปโฟลเดอร์และไฟล์ที่ตรงตามเงื่อนไข:</span>
            <span style="color: #34d399; font-size: 0.85rem;">พบ ${res.total_folders} โฟลเดอร์ (${res.total_prompt_files} ไฟล์)</span>
          </div>
          <div style="line-height: 1.6;">${folderTags}</div>
        `;
      } else {
        subfoldersSummary.style.display = 'none';
      }
    } catch (e) {
      subfoldersSummary.style.display = 'none';
    }
  }
  window.updatePromptRewriterSummary = updatePromptRewriterSummary;

  if (mainFolderInput) mainFolderInput.addEventListener('input', () => { saveRewriterState(); clearTimeout(summaryTimer); summaryTimer = setTimeout(updatePromptRewriterSummary, 350); });
  if (subfoldersInput) subfoldersInput.addEventListener('input', () => { saveRewriterState(); clearTimeout(summaryTimer); summaryTimer = setTimeout(updatePromptRewriterSummary, 350); });
  if (promptFilesInput) promptFilesInput.addEventListener('input', () => { saveRewriterState(); clearTimeout(summaryTimer); summaryTimer = setTimeout(updatePromptRewriterSummary, 350); });
  if (customInstructionInput) customInstructionInput.addEventListener('input', saveRewriterState);
  if (providerSelect) providerSelect.addEventListener('change', saveRewriterState);
  if (apiKeyInput) apiKeyInput.addEventListener('input', saveRewriterState);

  // Scan Prompts
  async function scanPromptRewriterBatch() {
    const mainFolder = mainFolderInput ? mainFolderInput.value.trim() : '';
    if (!mainFolder) {
      alert('กรุณาระบุโฟลเดอร์หลักสำหรับดึงข้อมูลก่อน');
      return;
    }
    const sub = subfoldersInput ? subfoldersInput.value.trim() : '';
    const pf = promptFilesInput ? promptFilesInput.value.trim() : '';

    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.innerHTML = '<span>⏳ กำลังสแกน...</span>';
    }
    logRewriter(`🔍 เริ่มสแกนโฟลเดอร์: ${mainFolder} (Subfolders: ${sub || 'ทั้งหมด'}, Files: ${pf || 'ทั้งหมด'})...`, 'system');

    try {
      const res = await jsonFetch('/api/prompt-rewriter/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: sub,
          prompt_files_str: pf
        })
      });

      if (res.ok) {
        promptRewriterQueue = res.items || [];
        renderRewriterQueue();
        logRewriter(`✅ สแกนพบทั้งหมด ${promptRewriterQueue.length} ไฟล์ Prompt`, 'success');
      } else {
        logRewriter(`⚠️ สแกนไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`, 'error');
        alert(`เกิดข้อผิดพลาดในการสแกน: ${res.error}`);
      }
    } catch (err) {
      logRewriter(`❌ เกิดข้อผิดพลาด: ${err.message}`, 'error');
      alert(`ไม่สามารถเชื่อมต่อ Server: ${err.message}`);
    } finally {
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.innerHTML = '<span>🔍 สแกนหาไฟล์ Prompt</span>';
      }
    }
  }

  if (scanBtn) scanBtn.addEventListener('click', scanPromptRewriterBatch);

  // Render Scanned Queue
  function renderRewriterQueue() {
    if (!queueList) return;
    const total = promptRewriterQueue.length;
    const checkedCount = promptRewriterQueue.filter(i => i.checked).length;

    if (promptCountBadge) promptCountBadge.textContent = `${total} Prompts Ready`;
    if (queueCountBadge) queueCountBadge.textContent = `${checkedCount}/${total} รายการ`;

    if (total === 0) {
      queueList.innerHTML = '<div style="padding: 24px; text-align: center; color: rgba(255,255,255,0.4); font-size: 0.9rem;">ไม่พบไฟล์ Prompt ในเงื่อนไขที่ระบุ</div>';
      return;
    }

    queueList.innerHTML = promptRewriterQueue.map((item, idx) => {
      const isChecked = item.checked ? 'checked' : '';
      const snippet = item.prompt_text ? item.prompt_text.slice(0, 140).replace(/</g, '&lt;') : '<i style="color: rgba(255,255,255,0.4);">(ไม่มีข้อความ)</i>';
      const bakBadge = item.has_backup ? '<span style="font-size: 0.72rem; padding: 1px 6px; background: rgba(52, 211, 153, 0.15); border: 1px solid rgba(52, 211, 153, 0.3); border-radius: 4px; color: #a7f3d0;">.bak มีแล้ว</span>' : '';

      return `
        <div class="seedance-queue-item" style="display: flex; gap: 12px; align-items: flex-start; padding: 10px 14px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px;">
          <input type="checkbox" data-index="${idx}" class="rewriter-item-check" ${isChecked} style="margin-top: 4px; width: 18px; height: 18px; accent-color: #7f5cff; cursor: pointer;" />
          <div style="flex-grow: 1; min-width: 0;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px;">
              <div style="font-weight: bold; font-size: 0.88rem; color: #8da6ff; display: flex; align-items: center; gap: 6px;">
                <span>[#${item.num || '-'}] โฟลเดอร์: ${item.subfolder_name}</span>
                <span style="color: rgba(255,255,255,0.4);">•</span>
                <span style="color: #a78bfa;">${item.prompt_file}</span>
                ${bakBadge}
              </div>
              <span style="font-size: 0.75rem; color: rgba(255,255,255,0.4);">${item.prompt_text ? item.prompt_text.length : 0} chars</span>
            </div>
            <div style="font-size: 0.8rem; color: rgba(255,255,255,0.65); line-height: 1.4; max-height: 48px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;">
              ${snippet}...
            </div>
          </div>
        </div>
      `;
    }).join('');

    queueList.querySelectorAll('.rewriter-item-check').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const idx = parseInt(e.target.getAttribute('data-index'), 10);
        if (promptRewriterQueue[idx]) {
          promptRewriterQueue[idx].checked = e.target.checked;
          const cCount = promptRewriterQueue.filter(i => i.checked).length;
          if (queueCountBadge) queueCountBadge.textContent = `${cCount}/${promptRewriterQueue.length} รายการ`;
        }
      });
    });
  }

  // Select / Deselect All
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      promptRewriterQueue.forEach(item => item.checked = true);
      renderRewriterQueue();
    });
  }
  if (deselectAllBtn) {
    deselectAllBtn.addEventListener('click', () => {
      promptRewriterQueue.forEach(item => item.checked = false);
      renderRewriterQueue();
    });
  }

  // Execute Batch Rewrite
  async function executePromptRewriterBatch() {
    if (isRewriting) return;
    const selectedItems = promptRewriterQueue.filter(i => i.checked);
    if (selectedItems.length === 0) {
      alert('กรุณาเลือกอย่างน้อย 1 รายการ Prompt ที่ต้องการปรับแก้');
      return;
    }

    const rules = [];
    if (ruleViolence && ruleViolence.checked) rules.push('violence');
    if (ruleThirdParty && ruleThirdParty.checked) rules.push('third_party');
    if (ruleAiCompliance && ruleAiCompliance.checked) rules.push('ai_compliance');

    const customInst = customInstructionInput ? customInstructionInput.value.trim() : '';
    const provider = providerSelect ? providerSelect.value : 'gemini';
    const apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
    const makeBackup = backupCheckbox ? backupCheckbox.checked : true;

    isRewriting = true;
    if (executeBtn) {
      executeBtn.disabled = true;
      executeBtn.innerHTML = '<span>⏳ กำลังส่ง AI ปรับแก้ Prompt...</span>';
    }
    if (progressContainer) {
      progressContainer.style.display = 'block';
      if (progressLabel) progressLabel.textContent = `กำลังแก้ 0/${selectedItems.length}...`;
      if (progressPercent) progressPercent.textContent = '0%';
      if (progressBar) progressBar.style.width = '0%';
    }

    logRewriter(`🚀 เริ่มส่งคำสั่ง AI Rewriter (${provider}) สำหรับ ${selectedItems.length} ไฟล์ Prompt...`, 'system');

    try {
      const res = await jsonFetch('/api/prompt-rewriter/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: selectedItems,
          rules: rules,
          custom_instruction: customInst,
          provider: provider,
          api_key: apiKey,
          make_backup: makeBackup
        })
      });

      if (res.ok) {
        logRewriter(`✨ ปรับแก้เสร็จสิ้นสำเร็จ ${res.success_count}/${res.total} รายการ!`, 'success');
        if (progressPercent) progressPercent.textContent = '100%';
        if (progressBar) progressBar.style.width = '100%';
        if (progressLabel) progressLabel.textContent = `เสร็จสิ้น ${res.success_count}/${res.total} รายการ`;

        renderRewriterDiffs(res.results || []);
        // Refresh scanned queue to reflect new backups and texts
        scanPromptRewriterBatch();
      } else {
        logRewriter(`⚠️ ปรับแก้ไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`, 'error');
        alert(`เกิดข้อผิดพลาด: ${res.error || 'ไม่สามารถปรับแก้ได้'}`);
      }
    } catch (err) {
      logRewriter(`❌ ข้อผิดพลาดในการเชื่อมต่อ: ${err.message}`, 'error');
      alert(`ข้อผิดพลาด: ${err.message}`);
    } finally {
      isRewriting = false;
      if (executeBtn) {
        executeBtn.disabled = false;
        executeBtn.innerHTML = '<span>✨ เริ่มแก้ Prompt ทั้งหมดที่เลือก (Start Rewrite)</span>';
      }
    }
  }

  if (executeBtn) executeBtn.addEventListener('click', executePromptRewriterBatch);

  // Render Diffs Before/After
  function renderRewriterDiffs(results) {
    if (!diffContainer) return;
    if (!results || results.length === 0) {
      diffContainer.innerHTML = '<div style="padding: 24px; text-align: center; color: rgba(255,255,255,0.4); font-size: 0.85rem;">ไม่มีข้อมูลการปรับแก้</div>';
      return;
    }

    diffContainer.innerHTML = results.map(r => {
      const statusBadge = r.ok
        ? '<span style="color: #34d399; font-size: 0.78rem; font-weight: bold; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); padding: 2px 8px; border-radius: 6px;">✅ บันทึกทับแล้ว</span>'
        : `<span style="color: #f87171; font-size: 0.78rem; font-weight: bold; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); padding: 2px 8px; border-radius: 6px;">❌ ล้มเหลว: ${r.error || ''}</span>`;

      const backupBtn = r.backup_created
        ? `<button type="button" class="secondary btn-restore-prompt" data-path="${r.prompt_path}" style="padding: 4px 10px; font-size: 0.75rem; border-radius: 6px; margin: 0; color: #fbbf24; border-color: rgba(251, 191, 36, 0.35);">↩️ กู้คืนจาก .bak</button>`
        : '';

      const origText = (r.original_text || '').replace(/</g, '&lt;');
      const newText = (r.rewritten_text || '').replace(/</g, '&lt;');

      return `
        <div style="background: rgba(15, 23, 42, 0.6); border: 1px solid rgba(141, 166, 255, 0.2); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 6px;">
            <div style="font-weight: bold; font-size: 0.85rem; color: #8da6ff;">📄 ${r.prompt_file}</div>
            <div style="display: flex; gap: 8px; align-items: center;">
              ${statusBadge}
              ${backupBtn}
            </div>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px; font-size: 0.8rem;">
            <!-- Before -->
            <div style="background: rgba(239, 68, 68, 0.05); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 6px; padding: 8px;">
              <div style="color: #fca5a5; font-weight: bold; margin-bottom: 3px; font-size: 0.75rem;">❌ ข้อความเดิม (Before):</div>
              <div style="color: rgba(255,255,255,0.7); max-height: 80px; overflow-y: auto; white-space: pre-wrap; font-family: monospace; font-size: 0.76rem;">${origText}</div>
            </div>

            <!-- After -->
            <div style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 6px; padding: 8px;">
              <div style="color: #6ee7b7; font-weight: bold; margin-bottom: 3px; font-size: 0.75rem;">✨ ข้อความที่แก้ใหม่ (After - ${r.model || r.provider}):</div>
              <div style="color: #fff; max-height: 120px; overflow-y: auto; white-space: pre-wrap; font-family: monospace; font-size: 0.76rem;">${newText}</div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Bind restore buttons
    diffContainer.querySelectorAll('.btn-restore-prompt').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const filePath = e.target.getAttribute('data-path');
        if (!filePath) return;
        if (!confirm('ต้องการกู้คืนไฟล์ต้นฉบับจากไฟล์สำรอง (.bak) ใช่หรือไม่?')) return;

        try {
          const res = await jsonFetch('/api/prompt-rewriter/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_path: filePath })
          });
          if (res.ok) {
            logRewriter(`↩️ กู้คืนไฟล์ต้นฉบับสำเร็จ: ${filePath}`, 'success');
            alert('กู้คืนไฟล์ต้นฉบับสำเร็จ!');
            scanPromptRewriterBatch();
          } else {
            alert(`กู้คืนไม่สำเร็จ: ${res.error}`);
          }
        } catch (err) {
          alert(`เกิดข้อผิดพลาดในการกู้คืน: ${err.message}`);
        }
      });
    });
  }

  // Initial summary load if folder is pre-filled
  if (mainFolderInput && mainFolderInput.value.trim()) {
    updatePromptRewriterSummary();
  }
}

// Call on DOMContentLoaded or immediately
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPromptRewriterModule);
} else {
  initPromptRewriterModule();
}

// ==============================================================================
// Video Counter Frontend Module
// ==============================================================================

function initVideoCounterModule() {
  const mainFolderInput = document.getElementById('cfg_video_counter_main_folder');
  const subfoldersInput = document.getElementById('cfg_video_counter_subfolders');
  const targetInput = document.getElementById('cfg_video_counter_target');
  const browseFolderBtn = document.getElementById('browseVideoCounterMainFolderBtn');
  const pasteFolderBtn = document.getElementById('pasteVideoCounterMainFolderBtn');
  const summaryBox = document.getElementById('videoCounterSubfoldersSummary');
  const badgeCount = document.getElementById('videoCounterFolderCountBadge');
  const countBtn = document.getElementById('btnCountVideos');
  const folderList = document.getElementById('videoCounterFolderList');
  const resultBadge = document.getElementById('videoCounterResultBadge');
  const alertBanner = document.getElementById('videoCounterAlertBanner');
  const kpiTotalFolders = document.getElementById('kpiTotalFolders');
  const kpiTotalVideos = document.getElementById('kpiTotalVideos');
  const kpiMetFolders = document.getElementById('kpiMetFolders');
  const kpiBelowFolders = document.getElementById('kpiBelowFolders');
  const textReportArea = document.getElementById('videoCounterTextReportArea');
  const copyReportBtn = document.getElementById('btnCopyVideoCounterReport');
  const consoleBox = document.getElementById('videoCounterConsole');
  const clearConsoleBtn = document.getElementById('clearVideoCounterConsoleBtn');

  if (!mainFolderInput && !countBtn) return;

  function logVideoCounter(msg, type = 'info') {
    if (!consoleBox) return;
    const time = new Date().toLocaleTimeString();
    const line = document.createElement('div');
    line.className = `console-line ${type}`;
    line.textContent = `[${time}] ${msg}`;
    consoleBox.appendChild(line);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  }

  if (clearConsoleBtn) {
    clearConsoleBtn.addEventListener('click', () => {
      if (consoleBox) consoleBox.innerHTML = '<div class="console-line system">Console cleared. Ready.</div>';
    });
  }

  // Load persisted state
  try {
    const savedFolder = localStorage.getItem('cfg_video_counter_main_folder');
    if (savedFolder && mainFolderInput) mainFolderInput.value = savedFolder;

    const savedSub = localStorage.getItem('cfg_video_counter_subfolders');
    if (savedSub && subfoldersInput) subfoldersInput.value = savedSub;

    const savedTarget = localStorage.getItem('cfg_video_counter_target');
    if (savedTarget && targetInput) targetInput.value = savedTarget;
  } catch (e) {}

  function saveVideoCounterState() {
    try {
      if (mainFolderInput) localStorage.setItem('cfg_video_counter_main_folder', mainFolderInput.value.trim());
      if (subfoldersInput) localStorage.setItem('cfg_video_counter_subfolders', subfoldersInput.value.trim());
      if (targetInput) localStorage.setItem('cfg_video_counter_target', targetInput.value.trim());
    } catch (e) {}
  }

  // Update Summary debounce
  let summaryTimer = null;
  window.updateVideoCounterSummary = function() {
    if (summaryTimer) clearTimeout(summaryTimer);
    summaryTimer = setTimeout(async () => {
      saveVideoCounterState();
      const mainFolder = mainFolderInput ? mainFolderInput.value.trim() : '';
      const subfolders = subfoldersInput ? subfoldersInput.value.trim() : '';

      if (!mainFolder) {
        if (summaryBox) {
          summaryBox.style.display = 'none';
          summaryBox.innerHTML = '';
        }
        if (badgeCount) badgeCount.textContent = '0 Folders Ready';
        return;
      }

      try {
        const res = await jsonFetch('/api/video-counter/summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ main_folder: mainFolder, subfolders_str: subfolders })
        });

        if (res && res.ok) {
          const total = res.total_folders || 0;
          if (badgeCount) badgeCount.textContent = `${total} Folders Ready`;

          if (summaryBox) {
            summaryBox.style.display = 'block';
            if (total === 0) {
              summaryBox.innerHTML = `<span style="color: #f87171;">⚠️ ไม่พบโฟลเดอร์ย่อยที่ตรงกับเงื่อนไข: "${subfolders || 'ทุกโฟลเดอร์'}"</span>`;
            } else {
              const names = (res.folders || []).map(f => `<code style="background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; color: #8da6ff;">${f.name}</code>`).join(' ');
              summaryBox.innerHTML = `<span style="color: #34d399;">✓ พบ ${total} โจลเดอร์ที่พร้อมตรวจสอบ:</span> ${names}`;
            }
          }
        } else {
          if (badgeCount) badgeCount.textContent = '0 Folders Ready';
          if (summaryBox) {
            summaryBox.style.display = 'block';
            summaryBox.innerHTML = `<span style="color: #f87171;">⚠️ ${res.error || 'ไม่สามารถอ่านโฟลเดอร์ได้'}</span>`;
          }
        }
      } catch (err) {
        if (badgeCount) badgeCount.textContent = '0 Folders Ready';
      }
    }, 250);
  };

  if (mainFolderInput) {
    mainFolderInput.addEventListener('input', window.updateVideoCounterSummary);
    mainFolderInput.addEventListener('change', window.updateVideoCounterSummary);
  }
  if (subfoldersInput) {
    subfoldersInput.addEventListener('input', window.updateVideoCounterSummary);
    subfoldersInput.addEventListener('change', window.updateVideoCounterSummary);
  }
  if (targetInput) {
    targetInput.addEventListener('input', saveVideoCounterState);
    targetInput.addEventListener('change', saveVideoCounterState);
  }

  // Browse folder handler
  window.handleBrowseVideoCounterFolder = async function() {
    const input = document.getElementById('cfg_video_counter_main_folder');
    try {
      let res = null;
      try {
        res = await jsonFetch('/api/video-counter/browse-folder', { method: 'POST' });
      } catch (e) {
        res = await jsonFetch('/api/browse-directory', { method: 'POST' });
      }
      if (res && res.path) {
        if (input) {
          input.value = res.path;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveVideoCounterState();
        window.updateVideoCounterSummary();
        logVideoCounter(`📂 เลือกโฟลเดอร์: ${res.path}`, 'success');
        if (typeof showToast === 'function') showToast('เลือกโฟลเดอร์สำเร็จ!', 'success');
      }
    } catch (err) {
      logVideoCounter(`Browse folder error: ${err.message}`, 'error');
    }
  };

  if (browseFolderBtn) {
    browseFolderBtn.addEventListener('click', window.handleBrowseVideoCounterFolder);
  }

  // Paste folder handler
  window.handlePasteVideoCounterFolder = async function() {
    const input = document.getElementById('cfg_video_counter_main_folder');
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        const cleanPath = text.trim();
        if (input) {
          input.value = cleanPath;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveVideoCounterState();
        window.updateVideoCounterSummary();
        logVideoCounter(`📋 วาง Path โฟลเดอร์: ${cleanPath}`, 'success');
        if (typeof showToast === 'function') showToast('วาง Path สำเร็จ!', 'success');
      } else {
        if (typeof showToast === 'function') showToast('Clipboard ว่างเปล่า', 'error');
      }
    } catch (err) {
      logVideoCounter(`Clipboard read error: ${err.message}`, 'error');
    }
  };

  if (pasteFolderBtn) {
    pasteFolderBtn.addEventListener('click', window.handlePasteVideoCounterFolder);
  }

  // Copy report handler
  if (copyReportBtn) {
    copyReportBtn.addEventListener('click', async () => {
      const reportText = textReportArea ? textReportArea.value : '';
      if (!reportText || !reportText.trim()) {
        if (typeof showToast === 'function') showToast('ยังไม่มีรายงานให้คัดลอก', 'error');
        return;
      }
      try {
        await navigator.clipboard.writeText(reportText);
        logVideoCounter('📋 คัดลอกรายงานสรุปผลลง Clipboard สำเร็จ!', 'success');
        if (typeof showToast === 'function') showToast('คัดลอกรายงานสรุปสำเร็จ!', 'success');
      } catch (e) {
        logVideoCounter(`คัดลอกไม่สำเร็จ: ${e.message}`, 'error');
      }
    });
  }

  // Execute Count & Compare
  let isCounting = false;
  async function executeVideoCounter() {
    if (isCounting) return;
    const mainFolder = mainFolderInput ? mainFolderInput.value.trim() : '';
    if (!mainFolder) {
      alert('กรุณาระบุหรือเลือกโฟลเดอร์หลักก่อน');
      if (mainFolderInput) mainFolderInput.focus();
      return;
    }

    const subfolders = subfoldersInput ? subfoldersInput.value.trim() : '';
    const targetCount = targetInput ? parseInt(targetInput.value) || 10 : 10;

    isCounting = true;
    if (countBtn) {
      countBtn.disabled = true;
      countBtn.innerHTML = '<span>⏳ กำลังนับและตรวจสอบไฟล์วิดีโอ...</span>';
    }

    logVideoCounter(`🚀 เริ่มนับและตรวจสอบวิดีโอใน: ${mainFolder} (เป้าหมาย ${targetCount} วิดีโอ/โฟลเดอร์)...`, 'system');

    try {
      const res = await jsonFetch('/api/video-counter/count', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main_folder: mainFolder,
          subfolders_str: subfolders,
          target_count: targetCount
        })
      });

      if (res && res.ok) {
        logVideoCounter(
          `✨ ตรวจสอบเสร็จสิ้น: ทั้งหมด ${res.total_folders} โฟลเดอร์, ครบเกณฑ์ ${res.met_count}, ไม่ถึงเกณฑ์ ${res.below_count} (รวม ${res.total_videos} วิดีโอ)`,
          res.all_met ? 'success' : 'warning'
        );

        // Update KPIs
        if (kpiTotalFolders) kpiTotalFolders.textContent = res.total_folders;
        if (kpiTotalVideos) kpiTotalVideos.textContent = res.total_videos;
        if (kpiMetFolders) kpiMetFolders.textContent = res.met_count;
        if (kpiBelowFolders) kpiBelowFolders.textContent = res.below_count;

        // Update Text Report
        if (textReportArea) textReportArea.value = res.text_report || '';

        // Update Result Badge
        if (resultBadge) resultBadge.textContent = `${res.total_folders} โฟลเดอร์ (${res.total_videos} วิดีโอ)`;

        // Render Alert Banner for below-threshold folders
        renderAlertBanner(res);

        // Render Folder List Breakdown
        renderFolderBreakdown(res);

        if (typeof showToast === 'function') {
          if (res.all_met) {
            showToast(`ทุกโฟลเดอร์ครบตามเกณฑ์ (${res.total_videos} วิดีโอ)!`, 'success');
          } else {
            showToast(`พบ ${res.below_count} โฟลเดอร์ที่ไม่ถึงเกณฑ์`, 'error');
          }
        }
      } else {
        const errMsg = res ? res.error : 'เกิดข้อผิดพลาดในการตรวจสอบ';
        logVideoCounter(`❌ ล้มเหลว: ${errMsg}`, 'error');
        alert(`เกิดข้อผิดพลาด: ${errMsg}`);
      }
    } catch (err) {
      logVideoCounter(`❌ Connection error: ${err.message}`, 'error');
      alert(`Connection error: ${err.message}`);
    } finally {
      isCounting = false;
      if (countBtn) {
        countBtn.disabled = false;
        countBtn.innerHTML = '<span>🔍 เริ่มนับและตรวจสอบวิดีโอ (Count Videos)</span>';
      }
    }
  }

  if (countBtn) countBtn.addEventListener('click', executeVideoCounter);

  function renderAlertBanner(res) {
    if (!alertBanner) return;
    if (res.total_folders === 0) {
      alertBanner.style.display = 'none';
      alertBanner.innerHTML = '';
      return;
    }

    alertBanner.style.display = 'block';

    if (res.below_count > 0) {
      const belowItems = (res.below_target_folders || []).map(bf => {
        return `<li style="margin-bottom: 4px;">
          <strong>โฟลเดอร์ ${bf.folder_name}:</strong> มี <strong>${bf.video_count}</strong> วิดีโอ 
          <span style="color: #fca5a5;">(ขาดอีก ${bf.missing_count} วิดีโอ เพื่อให้ครบเกณฑ์ ${res.target_count})</span>
        </li>`;
      }).join('');

      alertBanner.innerHTML = `
        <div style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px; padding: 14px 18px; color: #fff;">
          <div style="font-weight: bold; font-size: 0.95rem; color: #f87171; display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
            <span>⚠️</span>
            <span>พบ ${res.below_count} โฟลเดอร์ที่ไม่ถึงเกณฑ์ที่กำหนด (&lt; ${res.target_count} วิดีโอ)</span>
          </div>
          <ul style="margin: 0; padding-left: 20px; font-size: 0.85rem; line-height: 1.5; color: rgba(255,255,255,0.9);">
            ${belowItems}
          </ul>
        </div>
      `;
    } else {
      alertBanner.innerHTML = `
        <div style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); border-radius: 12px; padding: 14px 18px; color: #fff;">
          <div style="font-weight: bold; font-size: 0.95rem; color: #34d399; display: flex; align-items: center; gap: 8px;">
            <span>🎉</span>
            <span>ยอดเยี่ยม! ทุกโฟลเดอร์มีจำนวนวิดีโอครบตามเกณฑ์ที่กำหนด (&gt;= ${res.target_count} วิดีโอ)</span>
          </div>
        </div>
      `;
    }
  }

  function renderFolderBreakdown(res) {
    if (!folderList) return;
    const folders = res.folders || [];
    if (folders.length === 0) {
      folderList.innerHTML = '<div style="padding: 24px; text-align: center; color: rgba(255,255,255,0.4); font-size: 0.9rem;">ไม่พบโฟลเดอร์สำหรับแสดงผล</div>';
      return;
    }

    folderList.innerHTML = folders.map(f => {
      const pct = Math.min(100, Math.round((f.video_count / f.target_count) * 100));
      const barColor = f.is_met ? 'linear-gradient(90deg, #10b981, #059669)' : 'linear-gradient(90deg, #ef4444, #f97316)';
      const borderColor = f.is_met ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.3)';
      const bgColor = f.is_met ? 'rgba(15, 23, 42, 0.6)' : 'rgba(239, 68, 68, 0.05)';

      const statusBadge = f.is_met
        ? `<span style="color: #34d399; font-size: 0.76rem; font-weight: bold; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); padding: 3px 8px; border-radius: 6px;">✅ ครบเกณฑ์${f.diff > 0 ? ' (+' + f.diff + ')' : ''}</span>`
        : `<span style="color: #f87171; font-size: 0.76rem; font-weight: bold; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); padding: 3px 8px; border-radius: 6px;">⚠️ ขาดอีก ${f.missing_count} วิดีโอ</span>`;

      const videoListHtml = (f.video_files && f.video_files.length > 0)
        ? `<details style="margin-top: 6px; font-size: 0.76rem; color: rgba(255,255,255,0.6);">
            <summary style="cursor: pointer; color: #8da6ff; user-select: none;">📁 ดูรายชื่อไฟล์ทั้งหมด (${f.video_files.length} ไฟล์)</summary>
            <div style="margin-top: 6px; padding: 6px 10px; background: rgba(0,0,0,0.25); border-radius: 6px; max-height: 120px; overflow-y: auto; font-family: monospace; line-height: 1.4;">
              ${f.video_files.map(v => `<div style="color: rgba(255,255,255,0.85); margin-bottom: 2px;">🎬 ${v}</div>`).join('')}
            </div>
          </details>`
        : `<div style="font-size: 0.76rem; color: rgba(255,255,255,0.4); margin-top: 4px;">(ไม่พบไฟล์วิดีโอในโฟลเดอร์นี้)</div>`;

      return `
        <div style="background: ${bgColor}; border: 1px solid ${borderColor}; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 1.1rem;">📁</span>
              <strong style="color: #fff; font-size: 0.92rem;">โฟลเดอร์ ${f.folder_name}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="font-weight: bold; font-size: 0.88rem; color: ${f.is_met ? '#34d399' : '#f87171'};">
                ${f.video_count} / ${f.target_count} ไฟล์
              </span>
              ${statusBadge}
            </div>
          </div>

          <!-- Progress Bar -->
          <div style="width: 100%; height: 6px; background: rgba(255,255,255,0.1); border-radius: 3px; overflow: hidden;">
            <div style="width: ${pct}%; height: 100%; background: ${barColor}; transition: width 0.3s;"></div>
          </div>

          <!-- File List -->
          ${videoListHtml}
        </div>
      `;
    }).join('');
  }

  // Initial summary load if folder is pre-filled
  if (mainFolderInput && mainFolderInput.value.trim()) {
    window.updateVideoCounterSummary();
  }
}

// Call on DOMContentLoaded or immediately
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initVideoCounterModule);
} else {
  initVideoCounterModule();
}




