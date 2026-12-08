import {
    getPanelData,
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../dnd/dataTransfer';

// Stand-in for a transfer object that is not a PanelTransfer (upstream used
// the paneview's PaneTransfer here, which Karapax does not ship).
class PaneTransfer {
    constructor(
        public readonly viewId: string,
        public readonly paneId: string
    ) {}
}

describe('dataTransfer', () => {
    describe('getPanelData', () => {
        test('should be undefined when there is no local transfer object', () => {
            expect(getPanelData()).toBeUndefined();
        });

        test('should be undefined when there is a local transfer object that is not a PanelTransfer', () => {
            LocalSelectionTransfer.getInstance<PaneTransfer>().setData(
                [new PaneTransfer('viewId', 'groupId')],
                PaneTransfer.prototype
            );

            expect(getPanelData()).toBeUndefined();
        });

        test('should retrieve the PanelTransfer object when transfer is active', () => {
            const transferObject = new PanelTransfer(
                'viewId',
                'groupId',
                'panelId'
            );
            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [transferObject],
                PanelTransfer.prototype
            );

            expect(getPanelData()).toBe(transferObject);
        });

        test('should retrieve the PanelTransfer when a new transfer overrides an existing one', () => {
            LocalSelectionTransfer.getInstance<PaneTransfer>().setData(
                [new PaneTransfer('viewId', 'groupId')],
                PaneTransfer.prototype
            );

            expect(getPanelData()).toBeUndefined();

            const transferObject = new PanelTransfer(
                'viewId',
                'groupId',
                'panelId'
            );
            LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                [transferObject],
                PanelTransfer.prototype
            );

            expect(getPanelData()).toBe(transferObject);
        });
    });

});
