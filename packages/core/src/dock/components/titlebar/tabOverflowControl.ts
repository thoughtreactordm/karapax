
export type DropdownElement = {
    element: HTMLElement;
    update: (params: { tabs: number }) => void;
    dispose?: () => void;
};

export function createDropdownElementHandle(): DropdownElement {
    const el = document.createElement('div');
    el.className = 'kx-tabs-overflow-dropdown-default';

    const text = document.createElement('span');
    text.textContent = ``;
    // Headless default: a text glyph the host can restyle or replace.
    const icon = document.createElement('span');
    icon.className = 'kx-tabs-overflow-dropdown-glyph';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '›';
    el.appendChild(icon);
    el.appendChild(text);

    return {
        element: el,
        update: (params: { tabs: number }) => {
            text.textContent = `${params.tabs}`;
        },
    };
}
