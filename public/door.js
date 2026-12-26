// A link can carry the passcode after the #, which browsers never send to the server.
const code = document.getElementById('code');
const answer = document.getElementById('answer');
code.value = decodeURIComponent(location.hash.slice(1));

document.getElementById('door').addEventListener('submit', async (event) => {
  event.preventDefault();
  answer.textContent = 'Checking the list. Twice…';
  try {
    const response = await fetch('/api/enter', { method: 'POST', headers: { 'x-grinch': '1' }, body: JSON.stringify({ code: code.value }) });
    if (response.ok) location.replace('/');
    else answer.textContent = (await response.json()).error;
  } catch {
    answer.textContent = 'The door is frozen shut. Try again in a moment.';
  }
});
