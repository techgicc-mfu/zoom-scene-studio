; Scene badge: fixed entry at the start of its C section (0xC0118E00+, built by scripts/build_scene_badge.py).
; patches/scene-badge.yaml retargets the callp at 0xC00BB0EC here (it used to go to lbox_draw, which sbadge calls on).
        .sect   ".vectors"
        .nocmp
        .global sbadge_draw
        B       .S2     sbadge_draw     ; +0 callp at 0xC00BB0EC (A4 = arg, B3 = return)
        NOP     5
