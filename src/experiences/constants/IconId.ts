export const IconId = {
    BUTTON_A: 'BUTTON_A',
    BUTTON_X: 'BUTTON_X',
    CELL_EMPTY: 'CELL_EMPTY',
    CELL_FILL: 'CELL_FILL',
    CELL_FILL_DYING: 'CELL_FILL_DYING',
    CONTROLLER: 'CONTROLLER',
    GAMEPAD_B: 'GAMEPAD_B',
    GAMEPAD_LS: 'GAMEPAD_LS',
    GAMEPAD_RS: 'GAMEPAD_RS',
    GAMEPAD_RT: 'GAMEPAD_RT',
    KEY_D: 'KEY_D',
    KEY_ENTER: 'KEY_ENTER',
    KEY_K: 'KEY_K',
    KEY_L: 'KEY_L',
    KEY_Q: 'KEY_Q',
    KEY_S: 'KEY_S',
    KEY_SPACE: 'KEY_SPACE',
    KEY_Z: 'KEY_Z',
    MOUSE: 'MOUSE',
} as const;

export type IconId = (typeof IconId)[keyof typeof IconId];
