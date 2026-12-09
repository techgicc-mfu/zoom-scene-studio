; Scene save (N4B): fixed entries at the start of the block at 0xC0124200 (built by scripts/build_scene_save.py).
;  +0  the draw callp 0xC00BB0EC (A4 = arg, B3 = return)
; +48  the Program Change call
;  +8  the menu ENTER window (settings.S mk_enter, 0x1181F0F0): menu_asm below
; +16  "SAVE SCENE", +32 "SAVED" (the last menu entry's name, set from scnx_draw / scnx_save)
        .sect   ".vectors"
        .nocmp
        .global scnx_draw
        .global scnx_save
        .global scnx_pc
        .global scnx_s_save
        .global scnx_s_saved
        B       .S2     scnx_draw
        NOP     5
        B       .S2     menu_asm
        NOP     5
scnx_s_save:
        .string "SAVE SCENE"
        .space  6
scnx_s_saved:
        .string "SAVED"
        .space  11
        B       .S2     scnx_pc             ; +48: the Program Change call 0xC00AEE90 (A4 = type, B4, A6 = program, B6; B3 = return)
        NOP     5

; The mixer's mk_enter window (menu_enter.S) plus entry 6: A3 = entry. Entries 2-6 go to the screen in MENUSCR; entry 6 now saves the
; scene and stays on the menu (SET_SCREEN(0, 6)). Continues at 0x1181F110 (the `[a1] b goto16` after the window).
menu_asm:
        mvkl    .S1     0xC00F60B8, a5      ; MENUSCR
        mvkh    .S1     0xC00F60B8, a5
        cmplt   .L1     1, a3, a1           ; entries 2-6 are ours
        ldbu    .D1T1   *+a5[a3], a4
        mvk     .L2     0, b4
        nop     4
        stb     .D1T1   a3, *+a5[7]         ; MENUSCR[7] = the entry
        mvk     .L1     6, a0
        cmpeq   .L1     a3, a0, a0
  [!a0] b       .S1     mret
        nop     5
        b       .S2     scnx_save
        addkpc  .S2     m6, b3, 4
m6:
        mvk     .L1     1, a1
        mvk     .L1     0, a4
        mvk     .L2     6, b4
mret:
        mvkl    .S2     0x1181F110, b0
        mvkh    .S2     0x1181F110, b0
        b       .S2     b0
        nop     5
