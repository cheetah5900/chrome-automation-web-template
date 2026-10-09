import os
import glob
import re

BASE_DIR = '/Users/litarcopperkaikem/Library/CloudStorage/GoogleDrive-cheetah6541@gmail.com/My Drive/Knowledge Vault/Project/AI shorts/Channels/2 - ผักกาดการละคร - ละครไทย'

# -------------------------------------------------------------
# 1. Update Story 34 Image Prompts
# -------------------------------------------------------------
def update_story_34():
    files = sorted(glob.glob(f'{BASE_DIR}/34/4 - Image Prompt/EP01/*.md'))
    patterns_34 = [
        # Akkharadet special in scene 8
        (r', an arrogant wealthy middle-aged Thai businessman with slicked hair, wearing an expensive formal tailored suit and gold accessories, strolls in pompously with an arrogant gait,', ','),
        # Akkharadet general
        (r', an arrogant wealthy middle-aged Thai businessman with slicked hair, wearing an expensive formal tailored suit and gold accessories,', ''),
        (r', an arrogant wealthy middle-aged Thai businessman with slicked hair, wearing an expensive formal tailored suit and gold accessories\.', '.'),
        (r', an arrogant wealthy middle-aged Thai businessman with slicked hair, wearing an expensive formal tailored suit and gold accessories', ''),
        # Old-Faced Kid
        (r', an extremely short 120 cm tall child with a weathered elderly grandfather face, swept-back blonde hair, wearing a miniature tailored black suit jacket with white shirt and red necktie,', ''),
        (r', the tiny 120 cm child with an elderly grandfather face and blonde hair wearing his miniature black suit and red necktie,', ''),
        (r', an extremely short 120 cm tall child with a weathered elderly grandfather face, swept-back blonde hair, wearing a miniature tailored black suit jacket with white shirt and red necktie\'s', "'s"),
        (r', an extremely short 120 cm tall child with a weathered elderly grandfather face, swept-back blonde hair, wearing a miniature tailored black suit jacket with white shirt and red necktie\.', '.'),
        (r', an extremely short 120 cm tall child with a weathered elderly grandfather face, swept-back blonde hair, wearing a miniature tailored black suit jacket with white shirt and red necktie', ''),
        (r'miniature tailored black suit jacket', 'inner pocket'),
        # Preeya
        (r', a haughty Thai nurse with styled dark hair in a sharp tailored hospital nurse uniform with medical badge, wearing a sneering dismissive expression,', ''),
        (r', a haughty Thai nurse with styled dark hair in a sharp tailored hospital nurse uniform with medical badge,', ''),
        (r', a haughty Thai nurse with styled dark hair in a sharp tailored hospital nurse uniform with medical badge\.', '.'),
        (r', a haughty Thai nurse with styled dark hair in a sharp tailored hospital nurse uniform with medical badge', ''),
        # Director Thana
        (r', a distinguished senior Thai hospital director with neat silver-streaked hair, wearing a crisp white doctor\'s lab coat over a formal dark business suit with hospital director badge,', ''),
        (r', a distinguished senior Thai hospital director with neat silver-streaked hair, wearing a crisp white doctor\'s lab coat over a formal dark business suit with hospital director badge\.', '.'),
        (r', a distinguished senior Thai hospital director with neat silver-streaked hair, wearing a crisp white doctor\'s lab coat over a formal dark business suit with hospital director badge', ''),
        # Mae Kanda
        (r', an adult Thai middle-aged mother with pale sickly face in a simple casual home dress,', ''),
        (r', an adult Thai middle-aged mother with pale sickly face in a simple casual home dress\.', '.'),
        (r', an adult Thai middle-aged mother with pale sickly face in a simple casual home dress', ''),
        (r' in her casual home outfit\.', '.'),
    ]

    count = 0
    for f in files:
        with open(f, 'r', encoding='utf-8') as fp:
            c = fp.read()
        
        # Preserve or create header from Character Each Scene
        sc_num = os.path.basename(f)[:2]
        ces_path = f'{BASE_DIR}/34/4 - Character Each Scene/EP01/{sc_num} - Scene {sc_num}.md'
        chars = []
        if os.path.exists(ces_path):
            with open(ces_path, 'r', encoding='utf-8') as ces_fp:
                chars = [l.strip() for l in ces_fp if l.strip()]
        header = ', '.join([f'@img{idx+1} = {ch}' for idx, ch in enumerate(chars)])

        # Clean prompt body
        prompt_body = c
        if prompt_body.startswith('@img'):
            parts = prompt_body.split('\n\n', 1)
            prompt_body = parts[1] if len(parts) > 1 else parts[0]
        
        for pat, rep in patterns_34:
            prompt_body = re.sub(pat, rep, prompt_body)
        
        prompt_body = re.sub(r',\s*,', ',', prompt_body)
        prompt_body = re.sub(r'\s+,', ',', prompt_body)
        prompt_body = re.sub(r'Preeya,\s*and Akkharadet,', 'Preeya and Akkharadet', prompt_body)
        prompt_body = re.sub(r'\s+', ' ', prompt_body).strip()

        new_content = f'{header}\n\n{prompt_body}\n'
        with open(f, 'w', encoding='utf-8') as fp:
            fp.write(new_content)
        count += 1
    print(f'Updated Story 34 Image Prompts: {count} files.')

# -------------------------------------------------------------
# 2. Update Stories 35-40 Image Prompts
# -------------------------------------------------------------
def update_stories_35_to_40():
    for s in [35, 36, 37, 38, 39, 40]:
        files = sorted(glob.glob(f'{BASE_DIR}/{s}/4 - Image Prompt/EP01/*.md'))
        count = 0
        for f in files:
            with open(f, 'r', encoding='utf-8') as fp:
                c = fp.read()
            
            sc_num = os.path.basename(f)[:2]
            ces_path = f'{BASE_DIR}/{s}/4 - Character Each Scene/EP01/{sc_num} - Scene {sc_num}.md'
            chars = []
            if os.path.exists(ces_path):
                with open(ces_path, 'r', encoding='utf-8') as ces_fp:
                    chars = [l.strip() for l in ces_fp if l.strip()]
            
            header = ', '.join([f'@img{idx+1} = {ch}' for idx, ch in enumerate(chars)])
            
            prompt_body = c
            if prompt_body.startswith('@img'):
                parts = prompt_body.split('\n\n', 1)
                prompt_body = parts[1] if len(parts) > 1 else parts[0]
            
            # Remove character description sentences: 'Name, an? ... .'
            prompt_body = re.sub(
                r'[A-Z][a-zA-Z\s-]+?,\s+(?:an?|the)\s+[^.]+?(?:wearing|in|dressed|suit|uniform|apron|dress|tuxedo|blazer|jacket|hat|sunglasses|jewelry|choker)[^.]+?\.\s*',
                '',
                prompt_body
            )

            # Handle 'Characters are ...'
            m = re.search(r'Characters are ([^\n]+)', prompt_body)
            if m:
                action = m.group(1).strip()
                first_w = action.split()[0]
                if first_w.endswith('ing') or first_w in ['walking', 'standing', 'sitting', 'sipping', 'strutting', 'holding', 'looking', 'raising']:
                    if len(chars) == 1:
                        sub = f'{chars[0]} is {action}'
                    elif len(chars) == 2:
                        sub = f'{chars[0]} and {chars[1]} are {action}'
                    elif len(chars) > 2:
                        sub = f'{", ".join(chars[:-1])} and {chars[-1]} are {action}'
                    else:
                        sub = f'The characters are {action}'
                else:
                    sub = action
                prompt_body = prompt_body[:m.start()] + sub + prompt_body[m.end():]

            # Clean extra clothes/fluff words in action description
            clean_subs = [
                (r'over black suit jacket,\s*', ''),
                (r'in (?:miniature )?black suit\s*', ''),
                (r'in sharp blazer\s*', ''),
                (r'rich parent\s*', ''),
                (r'in a tuxedo and Kannika in gold evening gown\s*', 'and Kannika '),
                (r'in gold evening gown\s*', ''),
                (r'in formal silk dress\s*', ''),
                (r'the tiny (?:child|Old-Faced Kid)', 'Old-Faced Kid'),
                (r'the tiny child', 'Old-Faced Kid'),
                (r'from Phawat\'s (?:jacket|uniform)', 'from Phawat'),
                (r'onto Mae Kanda\'s blouse\s*', 'onto Mae Kanda '),
                (r'flaunting his luxury watch and tailored tuxedo\.\s*', 'smirking arrogantly. '),
                (r'surrounded by suited aides\.\s*', 'surrounded by his aides. '),
                (r'with hands in suit pockets,\s*', 'with hands in his pockets, '),
            ]
            for pat, rep in clean_subs:
                prompt_body = re.sub(pat, rep, prompt_body)
            
            prompt_body = re.sub(r'\s+', ' ', prompt_body).strip()
            new_content = f'{header}\n\n{prompt_body}\n'
            
            with open(f, 'w', encoding='utf-8') as fp:
                fp.write(new_content)
            count += 1
        print(f'Updated Story {s} Image Prompts: {count} files.')

# -------------------------------------------------------------
# 3. Clean Clothes Mentions in Animation Prompts (34-40)
# -------------------------------------------------------------
def update_animation_prompts():
    anim_subs = [
        (r' in a tailored black suit', ''),
        (r' from his suit', ' from his pocket'),
        (r' in a black suit', ''),
        (r' in his miniature black suit', ''),
        (r'Phawat in a tuxedo and Kannika in gold evening gown', 'Phawat and Kannika'),
        (r'in gold evening gown speaks to the lady in formal silk dress', 'speaks to the lady'),
        (r' crossing his arms over his black suit', ' crossing his arms'),
        (r' in black suit', ''),
    ]
    
    total_anim = 0
    for s in [34, 35, 36, 37, 38, 39, 40]:
        files = sorted(glob.glob(f'{BASE_DIR}/{s}/4 - Animation Prompt/EP01/*.md'))
        for f in files:
            with open(f, 'r', encoding='utf-8') as fp:
                c = fp.read()
            orig = c
            for pat, rep in anim_subs:
                c = re.sub(pat, rep, c)
            if c != orig:
                with open(f, 'w', encoding='utf-8') as fp:
                    fp.write(c)
                total_anim += 1
    print(f'Updated Animation Prompts: {total_anim} files.')

if __name__ == '__main__':
    update_story_34()
    update_stories_35_to_40()
    update_animation_prompts()
