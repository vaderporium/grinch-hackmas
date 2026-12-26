// Grin:)ch's voice and ears, through the Deepgram connector.
export function voiceBox({ gateway }) {
  async function call(path, type, body) {
    const response = await fetch(`${gateway}/v1/${path}`, { method: 'POST', headers: { 'content-type': type }, body, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Deepgram: ${response.status} ${(await response.text()).slice(0, 200)}`);
    return response;
  }
  return {
    async speak(line) {
      const text = line.replace(/Grin:\)ch/g, 'Grinch').slice(0, 1500);
      const response = await call('speak?model=aura-2-draco-en&encoding=mp3', 'application/json', JSON.stringify({ text }));
      return Buffer.from(await response.arrayBuffer());
    },
    async listen(audio, type) {
      const heard = await (await call('listen?model=nova-3&smart_format=true', type, audio)).json();
      return heard.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
    },
  };
}
