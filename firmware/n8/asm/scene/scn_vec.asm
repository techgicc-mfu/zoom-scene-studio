; Native scenes (N2): fixed entries at the start of its C section (built by scripts/build_scene_sysex.py).
;   +0  callp at 0xC00AEEE0 (end of Task_MIDI's byte loop; diag.yaml's callp diag_me, which scn_me calls itself)
;   +8  scn_load(rig, cache), called by the scene engine (A4 = rig, B4 = cache, returns A4)
        .sect   ".vectors"
        .nocmp
        .global scn_me, scn_load, scn_mend, scn_b3
        B       .S2     scn_me          ; +0
        NOP     5
        B       .S2     scn_load        ; +8
        NOP     5

        .sect   ".text"
        .nocmp
; Task_MIDI's scratch registers are free here, as at diag_me; B3 is the return into it, kept in scn_b3 while the C runs.
scn_me:
        MVKL    .S1     scn_b3, A0
        MVKH    .S1     scn_b3, A0
        STW     .D1T2   B3, *A0
        MVKL    .S2     0xC00F3198, B5  ; diag's vector +152 (B diag_me): it runs the clock code and diag_mend, then returns to B3
        MVKH    .S2     0xC00F3198, B5
        B       .S2     B5
        ADDKPC  .S2     me1, B3, 4
me1:    B       .S2     scn_mend
        ADDKPC  .S2     me2, B3, 4
me2:    MVKL    .S1     scn_b3, A0
        MVKH    .S1     scn_b3, A0
        LDW     .D1T2   *A0, B3
        LDW     .D2T2   *+B14(216), B0  ; the read index, as clock.S and diag leave it
        NOP     4
        B       .S2     B3
        NOP     5
