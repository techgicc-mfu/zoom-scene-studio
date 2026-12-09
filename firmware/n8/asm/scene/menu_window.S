; The mixer's menu ENTER window (settings.S mk_enter, 0x1181F0F0, 32 bytes) becomes a jump to menu_asm (scnx_vec.asm, +8 of the save block).
        .text
        .nocmp
        mvkl    .S2     0xC0124208, b0
        mvkh    .S2     0xC0124208, b0
        b       .S2     b0
        nop     5
        nop
        nop
        nop
        nop
