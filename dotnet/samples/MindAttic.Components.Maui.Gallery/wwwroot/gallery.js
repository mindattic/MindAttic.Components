// The theme names the loaded mindattic.css defines, in its order: every [data-theme="..."] selector the Tokens CSS has.
window.galleryThemes = () => {
    const names = [];
    for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of rules) {
            for (const match of (rule.selectorText ?? "").matchAll(/\[data-theme="([^"]+)"\]/g)) {
                if (!names.includes(match[1])) names.push(match[1]);
            }
        }
    }
    return names;
};
