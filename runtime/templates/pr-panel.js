for (const btn of root.querySelectorAll('[data-copy-prompt]')) {
  btn.addEventListener('click', async event => {
    event.stopPropagation();
    const promptText = btn.getAttribute('data-copy-prompt') || '';
    if (!promptText) return;
    const originalLabel = btn.dataset.origLabel || btn.textContent || 'Copy for chat';
    btn.dataset.origLabel = originalLabel;
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(promptText);
        copied = true;
      } catch {}
    }
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = promptText;
      textarea.setAttribute('readonly', '');
      textarea.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
      document.body.append(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {}
      textarea.remove();
    }
    btn.textContent = copied ? 'Copied' : 'Copy failed';
    setTimeout(() => {
      if (btn.isConnected) btn.textContent = originalLabel;
    }, 1600);
  }, { signal: lifecycle.signal });
}
