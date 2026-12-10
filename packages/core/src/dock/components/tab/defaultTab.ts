import { CompositeDisposable } from '../../../lifecycle';
import type { ITabRenderer, GroupPanelPartInitParameters } from '../../types';
import { addDisposableListener } from '../../../events';

export class DefaultTab extends CompositeDisposable implements ITabRenderer {
    private readonly _element: HTMLElement;
    private readonly _content: HTMLElement;
    private readonly action: HTMLElement;
    private _title: string | undefined;

    get element(): HTMLElement {
        return this._element;
    }

    constructor() {
        super();

        this._element = document.createElement('div');
        this._element.className = 'kx-default-tab';

        this._content = document.createElement('div');
        this._content.className = 'kx-default-tab-content';

        this.action = document.createElement('div');
        this.action.className = 'kx-default-tab-action';
        // Headless default: a text glyph the host can restyle or replace.
        this.action.setAttribute('role', 'button');
        this.action.setAttribute('aria-label', 'Close');
        const glyph = document.createElement('span');
        glyph.className = 'kx-default-tab-action-glyph';
        glyph.setAttribute('aria-hidden', 'true');
        glyph.textContent = '×';
        this.action.appendChild(glyph);

        this._element.appendChild(this._content);
        this._element.appendChild(this.action);

        this.render();
    }

    init(params: GroupPanelPartInitParameters): void {
        this._title = params.title;

        this.addDisposables(
            params.api.onDidTitleChange((event) => {
                this._title = event.title;
                this.render();
            }),
            addDisposableListener(this.action, 'pointerdown', (ev) => {
                ev.preventDefault();
            }),
            addDisposableListener(this.action, 'click', (ev) => {
                if (ev.defaultPrevented) {
                    return;
                }

                ev.preventDefault();
                // A click is a user gesture: report the close as `'user'`.
                // Custom tab renderers can close the same way.
                params.containerApi.batch(() => params.api.close(), {
                    reason: 'user',
                });
            })
        );

        this.render();
    }

    private render(): void {
        if (this._content.textContent !== this._title) {
            this._content.textContent = this._title ?? '';
        }
    }
}
