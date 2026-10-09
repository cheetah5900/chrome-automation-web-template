import urllib.request
import urllib.parse
import json
import time
import os
import re

out_dir = "/Users/litarcopperkaikem/Library/CloudStorage/GoogleDrive-cheetah6541@gmail.com/My Drive/Knowledge Vault/Project/AI shorts/Channels/2 - ผักกาดการละคร - ละครไทย/34/7 - Videos/EP01"
os.makedirs(out_dir, exist_ok=True)

# 1-to-1 Mapping of Scene number to preferred tile index and alternative tile index
scene_mapping = {
    5:  [32, 38],
    6:  [31, 35, 37],
    7:  [34, 36],
    8:  [33, 29],
    10: [30],
    11: [24, 26],
    12: [28, 25],
    15: [23, 27],
    17: [22, 27],
    20: [21],
    21: [20],
    25: [15, 19],
    27: [14, 18],
    31: [13, 17],
    32: [12, 16],
    33: [11],
    34: [7, 10],
    35: [6],
    36: [5, 9],
    37: [4, 8],
    38: [3],
    39: [0, 2],
    40: [1]
}

def get_tile_signed_url(tile_index: int) -> str:
    js = f"""(async () => {{
        window._intercepted = [];
        if (!window._hooked) {{
            window._hooked = true;
            const origFetch = window.fetch;
            window.fetch = async function(...args) {{
                try {{
                    let u = "";
                    if (typeof args[0] === "string") u = args[0];
                    else if (args[0] && typeof args[0].url === "string") u = args[0].url;
                    if (u && u.includes("flow-content.google/video/")) {{
                        window._intercepted.push(u);
                    }}
                }} catch (e) {{}}
                return origFetch.apply(this, args);
            }};
        }}

        const tiles = Array.from(document.querySelectorAll("flow-video-tile"));
        const targetTile = tiles[{tile_index}];
        if (!targetTile) return {{ error: "tile not found" }};

        // Scroll tile into view if needed
        targetTile.scrollIntoView({{ behavior: "instant", block: "center" }});
        await new Promise(r => setTimeout(r, 200));

        const moreBtn = targetTile.querySelector("button[aria-label*=\\"More\\"], button[aria-label*=\\"ตัวเลือก\\"]");
        if (!moreBtn) return {{ error: "more btn not found" }};
        moreBtn.click();
        await new Promise(r => setTimeout(r, 350));

        const dlBtn = Array.from(document.querySelectorAll(".mat-mdc-menu-content button, [role=\\"menuitem\\"]")).find(b => (b.innerText || "").includes("Download") || (b.innerText || "").includes("ดาวน์โหลด"));
        if (!dlBtn) {{
            const backdrops = Array.from(document.querySelectorAll(".cdk-overlay-backdrop"));
            backdrops.forEach(b => b.click());
            return {{ error: "download menu item not found" }};
        }}
        dlBtn.click();
        await new Promise(r => setTimeout(r, 350));

        const p720 = Array.from(document.querySelectorAll(".mat-mdc-menu-content button, [role=\\"menuitem\\"]")).find(b => (b.innerText || "").includes("720p") || (b.innerText || "").includes("Original size"));
        if (!p720) {{
            const backdrops = Array.from(document.querySelectorAll(".cdk-overlay-backdrop"));
            backdrops.forEach(b => b.click());
            return {{ error: "720p item not found" }};
        }}
        p720.click();

        let signedUrl = "";
        for (let w = 0; w < 40; w++) {{
            const raw = window._intercepted || [];
            for (let i = raw.length - 1; i >= 0; i--) {{
                const u = raw[i];
                if (typeof u === "string" && u.includes("flow-content.google/video/")) {{
                    signedUrl = u;
                    break;
                }}
            }}
            if (signedUrl) break;
            await new Promise(r => setTimeout(r, 100));
        }}

        const backdrops = Array.from(document.querySelectorAll(".cdk-overlay-backdrop"));
        backdrops.forEach(b => b.click());

        return {{ success: !!signedUrl, signedUrl }};
    }})()"""
    url = "http://127.0.0.1:6969/api/flow/inspect-tab?js=" + urllib.parse.quote(js)
    req = urllib.request.Request(url)
    with urllib.request.urlopen(req, timeout=30) as res:
        data = json.loads(res.read().decode())
        result = data.get("result", {}).get("res", {}).get("result", {})
        return result.get("signedUrl", "")

def download_file(signed_url: str, dest_path: str) -> int:
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
        "Referer": "https://flow.google.com/"
    }
    req = urllib.request.Request(signed_url, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as resp:
        with open(dest_path, "wb") as f:
            f.write(resp.read())
    return os.path.getsize(dest_path)

def clean_downloads():
    dl_dir = os.path.expanduser("~/Downloads")
    if os.path.exists(dl_dir):
        for f in os.listdir(dl_dir):
            if f.endswith(".mp4") and re.search(r'_\d{14}\.mp4$', f):
                try:
                    os.remove(os.path.join(dl_dir, f))
                except Exception:
                    pass

print("🚀 Starting bulk download for all 23 target scenes from Google Flow...")
results = []
for sc_num in sorted(scene_mapping.keys()):
    tile_indices = scene_mapping[sc_num]
    dest_file = os.path.join(out_dir, f"{sc_num:02d} - Scene {sc_num:02d}.mp4")
    
    downloaded = False
    for tile_idx in tile_indices:
        print(f"📥 Processing Scene {sc_num:02d} (Tile {tile_idx})...")
        for attempt in range(2):
            try:
                signed_url = get_tile_signed_url(tile_idx)
                if not signed_url:
                    time.sleep(1.0)
                    continue
                size_bytes = download_file(signed_url, dest_file)
                size_mb = size_bytes / (1024 * 1024)
                print(f"  ✅ Saved Scene {sc_num:02d}: {os.path.basename(dest_file)} ({size_mb:.2f} MB)")
                results.append((sc_num, tile_idx, size_mb, True))
                downloaded = True
                break
            except Exception as e:
                print(f"  ⚠️ Error downloading Scene {sc_num:02d} from Tile {tile_idx} (attempt {attempt+1}): {e}")
                time.sleep(1.5)
        if downloaded:
            break
            
    if not downloaded:
        print(f"  ❌ FAILED to download Scene {sc_num:02d} from tiles: {tile_indices}")
        results.append((sc_num, None, 0.0, False))
        
    time.sleep(0.5)

clean_downloads()

print("\n" + "="*60)
print(f"{'Scene':<10} | {'Tile':<8} | {'Size (MB)':<10} | {'Status'}")
print("-" * 60)
for sc, tile, mb, ok in results:
    status_str = "SUCCESS" if ok else "FAILED"
    print(f"Scene {sc:02d}   | Tile {str(tile):<4} | {mb:>6.2f} MB  | {status_str}")
print("="*60)
