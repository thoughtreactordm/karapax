import { addGhostImage } from '../../dnd/ghost';

describe('ghost', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllTimers();
    });

    test('that a custom class is added, the element is added to the document and all is removed afterwards', () => {
        const dataTransferMock = vi.fn(function () {
            return {
                setDragImage: vi.fn(),
            };
        });

        const element = document.createElement('div');
        const dataTransfer = new dataTransferMock() as unknown as DataTransfer;

        addGhostImage(dataTransfer, element);

        expect(element.className).toBe('kx-dragged');
        expect(element.parentElement).toBe(document.body);
        expect(dataTransfer.setDragImage).toHaveBeenCalledTimes(1);
        expect(dataTransfer.setDragImage).toHaveBeenCalledWith(element, 0, 0);

        vi.runAllTimers();

        expect(element.className).toBe('');
        expect(element.parentElement).toBeNull();
    });
});
