import asyncio, edge_tts, sys
sys.path.insert(0,'.')
from lines import LINES, N
async def main():
    for k,(v,t,r) in LINES.items():
        await edge_tts.Communicate(t, v, rate=("+10%" if v==N else r)).save(f"audio/{k}.mp3")
asyncio.run(main())
