# Asset Plan

## Assets to attach or create

### 1. Character assets

- Lakshmi: 2D sticky-note cut-out, Bengaluru street-food vendor, apron, vegetable basket, phone
- Ramesh: 2D sticky-note cut-out, street-food vendor, cash box, phone, supplier notebook
- Street Saathi: friendly blue-and-yellow sticky-note helper, simple microphone icon
- Partner lender: neutral lender card, not a bank logo and not a government seal

### 2. Product/UI assets

Use the real prototype screens from the codebase when possible. For the video, simplify them to:

- One large microphone button
- Four tiles: Sales, Stock bought, Money owed, Tomorrow’s shortfall
- Checked-number shield/tick
- One next-step card with a Listen button
- Seven-day close timeline
- Saathi cash-flow score card
- Consent card: “Share these records with partner lender?”
- Final partner card: “Partner lender independently assesses and decides”

### 3. Problem illustrations

- UPI transaction column with clear digital entries
- Cash notes floating separately
- Oil bottle, gas cylinder, milk packet and vegetable crate
- Supplier dues written on small paper slips
- Messy handwritten “How much is left?” note
- Empty salary-slip/document folder to represent informal income

### 4. Product-transition illustrations

- Speech bubble entering the microphone
- Speech bubble transforming into structured data tiles
- Data tiles passing through a check shield
- Daily tiles stacking into a seven-day record
- Consent tap before partner sharing

## Image-generation prompts

### Character sheet prompt

```text
Create a clean 2D hand-drawn sticky-note character sheet for a warm Indian fintech explainer. Include two separate characters: Lakshmi, a Bengaluru street-food vendor with an apron and vegetable basket; and Ramesh, a street-food vendor with a cash box and supplier notebook. Friendly expressive faces, simple thick outlines, bright paper textures, front-facing and 3/4 poses, transparent or plain paper background, no text, no logos, no photorealism.
```

### Market background prompt

```text
Create a colourful 2D hand-drawn Bengaluru street-market background for a sticky-note explainer video: small food stalls, vegetable crates, hanging lights, paper textures, warm evening light, open central space for two animated characters, no readable text, no logos, no photorealism.
```

### Sticky-note chaos prompt

```text
Create a 2D hand-drawn explainer frame showing a tired street vendor at closing time surrounded by messy sticky notes labelled only with simple icons: cash, cooking oil, gas cylinder, supplier dues and tomorrow’s stock. The centre should remain open for subtitles. Bright but slightly chaotic, friendly, no logos, no private information.
```

### Clean cash-flow prompt

```text
Create a clean 2D hand-drawn explainer frame where messy paper notes transform into four neat cards: Sales, Stock bought, Money owed and Tomorrow’s shortfall. Include a small verification shield and a microphone icon. Use simple English labels, blue and yellow accents, no logos beyond a generic phone UI.
```

## Video-generation restrictions

- Do not generate real people based on identifiable individuals.
- Do not generate real account numbers, phone numbers, addresses or personal financial records.
- Do not create a fake lender logo or imply government endorsement.
- Keep all UI text exactly as specified in the script.
- If Kannada/Hindi text renders incorrectly, use clean English subtitle cards and add the voiceover separately.

