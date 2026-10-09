import urllib.request
import urllib.parse
import json
import time

js = """(async () => {
    function safeGoBack() {
        const backBtn = document.querySelector("button.back-button, button[aria-label*=\\"Back button\\"], button[aria-label*=\\"Back\\"], button[aria-label*=\\"ย้อนกลับ\\"]") ||
                        Array.from(document.querySelectorAll("button")).find(b => (b.innerText || "").includes("arrow_back"));
        if (backBtn) {
            backBtn.click();
        } else if (window.location.pathname.includes("/edit/")) {
            window.history.back();
        }
    }

    const tiles = Array.from(document.querySelectorAll("flow-video-tile"));
    const results = [];
    for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const clickable = t.querySelector("flow-video-player, .container, img, video") || t;
        clickable.click();
        
        let p = "";
        let mid = "";
        for (let w = 0; w < 25; w++) {
            await new Promise(r => setTimeout(r, 100));
            const ep = document.querySelector("flow-expandable-prompt, .prompt-text, [class*=\\"expandable-prompt\\"]");
            if (ep && ep.innerText.trim()) {
                p = ep.innerText.replace(/keyboard_return|keyboard_arrow_down/g, "").replace(/\\s+/g, " ").trim();
                const m = window.location.pathname.match(/\\/edit\\/([0-9a-fA-F-]+)/);
                if (m) mid = m[1];
                break;
            }
        }
        safeGoBack();
        await new Promise(r => setTimeout(r, 500));
        results.push({ idx: i, mid: mid, prompt: p });
    }
    return results;
})()"""

url = "http://127.0.0.1:6969/api/flow/inspect-tab?js=" + urllib.parse.quote(js)
req = urllib.request.Request(url)
with urllib.request.urlopen(req, timeout=90) as res:
    data = json.loads(res.read().decode())
    items = data.get("result", {}).get("res", {}).get("result", [])
    print(f"Total tiles inspected: {len(items)}")
    with open("tile_prompts.json", "w", encoding="utf-8") as out:
        json.dump(items, out, ensure_ascii=False, indent=2)
    for it in items:
        idx = it.get("idx")
        mid = it.get("mid", "")[:8]
        prompt = it.get("prompt", "")[:70]
        print(f"[{idx:02d}] {mid}: {prompt}")
