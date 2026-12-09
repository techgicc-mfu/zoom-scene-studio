/* Scene badge (MS-50G, 70CDR 2.10 OS + Scene Studio engine): shows the current scene A-D on the pedal's own screen.
 * Hook: the draw callp 0xC00BB0EC (was lbox_draw); we draw into frame 0, mark the dirty pages, then call lbox_draw
 * (GRDLOOP status bar, which ends in the stock LCD gate 0xC00D5720).
 * LCD is 128 x 64 (8 pages of 128 bytes). Positions are first guesses from photos: every spot is checked at draw
 * time; v2 draws unconditionally in the top-right corner (v1 drew nothing: wrong slot-0 word and guessed positions).
 * Scene = engine state word 1 (0xC011BEC4), valid when word 3 is the engine's magic and Slot 0 is SCENE.ZDL.
 * The C must not use B14. */

#define FB ((volatile unsigned char *)0x11816800)
#define FB_DIRTY (*(volatile unsigned char *)0xC00EEBB0)
#define FONT7 ((const unsigned char *)0xC00E87D8)
#define KNOBS (*(volatile int *)0xC009D398)               /* knob pages shown, 0 = cover */
#define MODE (*(volatile int *)(0xC00EF748u + 320))       /* 0 play */
#define CUR_PATCH (*(volatile int *)(0xC00EF748u + 324))
#define PENDING (*(volatile int *)(0xC00EF748u + 340))
#define SLOT0 (*(volatile unsigned *)0xC009BF5C)          /* active slot 0, word 1 = its fxid (44 B per slot) */
#define ST(i) (((volatile unsigned *)0xC011BEC0)[i])
#define OVL_GET ((int (*)(int))0xC00CCD6C)
#define LBOX_DRAW ((int (*)(int))0xC00F5400)

#define SCENE_FXID 0x02000195u
#define STATE_MAGIC 0x5CE4E002u

/* v2: a 11 x 9 box in the top-right corner (x 116-126, y 1-9), XORed so it contrasts whatever is under it:
 * the scene letter shows as the inverse of the box. Drawn on every play-mode page (cover and knob pages). */
#define BX0 116
#define BX1 126
#define BY0 1
#define BY1 9

static void px(int x, int y, int op)                      /* 0 clear, 1 set, 2 invert */
{
    volatile unsigned char *p = FB + ((y >> 3) << 7) + x;
    unsigned char b = (unsigned char)(1u << (y & 7));
    if (op == 0) *p &= (unsigned char)~b;
    else if (op == 1) *p |= b;
    else *p ^= b;
}

static int get(int x, int y) { return FB[((y >> 3) << 7) + x] >> (y & 7) & 1; }

static void glyph(char c, int x, int y)                   /* inverts the 7-row glyph's inked pixels */
{
    const unsigned char *f = FONT7 + 7 * (unsigned char)c;
    int j, r;
    for (j = 0; j < 6; j++)
        for (r = 0; r < 7; r++)
            if (f[j] >> r & 1) px(x + j, y + r, 2);
}

static int uniform(int x0, int y0, int x1, int y1)        /* 0 mixed, 1 all clear, 2 all set */
{
    int x, y, s = 0;
    for (y = y0; y <= y1; y++)
        for (x = x0; x <= x1; x++) s += get(x, y);
    return s == 0 ? 1 : s == (x1 - x0 + 1) * (y1 - y0 + 1) ? 2 : 0;
}

static void mark(int y0, int y1)
{
    int p;
    for (p = y0 >> 3; p <= y1 >> 3; p++) FB_DIRTY |= (unsigned char)(1u << p);
}

int sbadge_draw(int a4)
{
    unsigned s = ST(1);
    if (ST(3) == STATE_MAGIC && s < 4 && SLOT0 == SCENE_FXID && (unsigned)CUR_PATCH <= 49u && !MODE && !PENDING && OVL_GET(0) == -1) {
        int x, y;
        for (y = BY0; y <= BY1; y++)
            for (x = BX0; x <= BX1; x++) px(x, y, 2);
        glyph((char)('A' + s), BX0 + 3, BY0 + 1);
        mark(BY0, BY1);
    }
    return LBOX_DRAW(a4);
}
