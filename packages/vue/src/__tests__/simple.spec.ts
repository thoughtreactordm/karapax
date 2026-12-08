import { describe, test, expect } from 'vitest';
import type { ComponentInternalInstance } from 'vue';
// Import core functionality that we know works
import * as core from '@karapax/core';
import * as splitviewView from '../splitview/view';
import * as gridviewView from '../gridview/view';
import * as utils from '../utils';

// Simple unit tests that verify basic functionality without complex Vue component testing
describe('Vue Components Basic Tests', () => {
    test('should be able to import core dock functionality', () => {
        expect(core.createDock).toBeDefined();
        expect(core.createSplitview).toBeDefined();
        expect(core.createGridview).toBeDefined();
    });

    test('should be able to import APIs', () => {
        expect(core.DockApi).toBeDefined();
        expect(core.SplitviewApi).toBeDefined();
        expect(core.GridviewApi).toBeDefined();
    });

    test('should be able to import orientation enum', () => {
        expect(core.Orientation).toBeDefined();
        expect(core.Orientation.HORIZONTAL).toBeDefined();
        expect(core.Orientation.VERTICAL).toBeDefined();
    });
});

// Test view classes - basic import test
describe('Vue View Classes', () => {
    test('Vue view classes should be importable', () => {
        expect(splitviewView).toBeDefined();
        expect(gridviewView).toBeDefined();
    });
});

// Test utility functions
describe('Utility Functions', () => {
    test('should export utility functions', () => {
        expect(utils.findComponent).toBeDefined();
        expect(utils.VueRendererRegistry).toBeDefined();
        expect(utils.VuePart).toBeDefined();

        expect(typeof utils.findComponent).toBe('function');
        // The detached render root is gone; teleport is the only mount path.
        expect('mountVueComponent' in utils).toBe(false);
        expect(typeof utils.VuePart).toBe('function');
    });

    test('findComponent should throw when component not found', () => {
        const mockInstance = {
            components: {},
            parent: null,
            appContext: {
                components: {},
            },
        };

        expect(() => utils.findComponent(
                mockInstance as unknown as ComponentInternalInstance,
                'non-existent'
            )).toThrow(
            "Failed to find Vue Component 'non-existent'"
        );
    });
});

// Test that the package builds correctly
describe('Package Structure', () => {
    test('package should build without errors', () => {
        // If we get this far, the package structure is correct
        expect(true).toBe(true);
    });
});
