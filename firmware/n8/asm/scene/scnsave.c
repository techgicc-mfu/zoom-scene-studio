/* Scene save and the unsaved marker (N4B). Code at 0xC0124200 (lent from the looper's region 1).
 *   scnx_draw   the draw callp 0xC00BB0EC (A4 = arg): a `*` left of the scene badge while the live sound differs from the stored scene,
 *               then the badge (sbadge_draw) as before; also keeps the menu entry's name ("SAVE SCENE" / "SAVED") right.
 *   scnx_save   the menu entry SAVE SCENE (it replaces KALEIDO): the live sound becomes the active scene.
 *               Scene A = the patch: the stock patch save (0xC00ACB3C), then the engine's cache of scene A is reloaded.
 *               Scenes B-D = the scene table: written into record 50 (the same save as the SysEx), then scn_load refills the cache.
 * A scene is compared and saved as the 64-byte blob of scn.c (trim, then 5 slots of 12 bytes: nine knob values packed LSB first, on bit).
 * Live values are read from the OS's active patch (0xC009BF58, 44 bytes per slot: word 0 on bit, word 1 fxid, words 2-10 the nine knobs;
 * slot 0 word 4 = the trim), the stored ones from the engine's cache of the scene (4 x 256-byte record images at 0xC011BF00).
 * Not compared or saved from the live state (the stored value stays): the cab id of a guitar amp (the OS owns it) and the knob the
 * expression pedal drives (its live value is the pedal's position, not the scene's).
 * N5: the play screen's cover (no knob pages shown) becomes the rig screen (rig_screen below): the rig name on top, the rig number 01-50 and the
 * scene letter A-D in the stock font scaled 4x, the effect chain as five boxes (filled = on, outline = off, 3-letter type from the effect id's
 * group, a bar under the one at the cursor) and the unsaved marker at the top left. Knob pages and every other screen are unchanged.
 * The C must not use B14. */

#define SCNX_HOSTED 0
#ifdef SCNX_HOST
#undef SCNX_HOSTED
#define SCNX_HOSTED 1
#endif

#define NPATCH 50
#define MAGIC 0x314E4353u
#define T_VALID 8
#define T_META 64
#define T_SCENES 464
#define SCENE_FXID 0x02000195u
#define STATE_MAGIC 0x5CE4E002u

#if SCNX_HOSTED
extern unsigned host_live[66];
extern unsigned char host_cache[1024];
extern unsigned char host_tab[10064];
extern unsigned host_state[16];
extern int host_cur, host_mode, host_pending, host_stock_saves, host_settings_saves, host_load_calls;
extern int host_rec_load(int, void *);
extern int scn_load(int, unsigned char *);
extern unsigned char host_fb[1024];
extern unsigned host_menu_name;
extern int host_knobs, host_cursor, host_view, host_gate_calls, host_gate_args[4], host_midi_flags;
extern int host_gate(int, int, int, int);
extern unsigned host_cursor_slot[36];
#define LIVE host_live
#define CACHE host_cache
#define TAB host_tab
#define ST(i) host_state[i]
#define CUR_PATCH host_cur
#define MODE host_mode
#define PENDING host_pending
#define STOCK_SAVE() (host_stock_saves++)
#define SAVE_SETTINGS_ALL() (host_settings_saves++)
#define REC_LOAD host_rec_load
#define SCN_LOAD scn_load
#define FB host_fb
#define FB_DIRTY_SET(m) ((void)(m))
#define OVL0 (-1)
#define BADGE(a) (a)
#define LBOX(a) (a)
#define KNOBS host_knobs
#define MIDI_FLAGS host_midi_flags
#define GATE host_gate
#define CURSOR host_cursor
#define VIEW host_view
#define CURSOR_SLOT host_cursor_slot
#define MENU_NAME host_menu_name
#define FONT_GLYPH(c) (host_font + 7 * (unsigned char)(c))
extern const unsigned char host_font[];
#else
#define LIVE ((volatile unsigned *)0xC009BF58)
#define CACHE ((unsigned char *)0xC011BF00)
#define TAB ((volatile unsigned char *)0xC0118BDCu)
#define ST(i) (((volatile unsigned *)0xC011BEC0)[i])
#define B14 0xC00EF748u
#define MODE (*(volatile int *)(B14 + 320))
#define CUR_PATCH (*(volatile int *)(B14 + 324))
#define PENDING (*(volatile int *)(B14 + 340))
#define STOCK_SAVE() ((void (*)(void))0xC00ACB3C)()
#define SAVE_SETTINGS_ALL() ((void (*)(int *))0xC00BA3E4)((int *)0xC009D8F8)
#define REC_LOAD ((int (*)(int, void *))0xC00B4AAC)
#define SCN_LOAD ((int (*)(int, unsigned char *))0xC011DC08)
#define FB ((volatile unsigned char *)0x11816800)
#define FB_DIRTY (*(volatile unsigned char *)0xC00EEBB0)
#define FB_DIRTY_SET(m) (FB_DIRTY |= (unsigned char)(m))
#define OVL0 ((int (*)(int))0xC00CCD6C)(0)
#define BADGE(a) ((int (*)(int))0xC011BC00)(a)
#define LBOX(a) ((int (*)(int))0xC00F5400)(a)
#define MIDI_FLAGS (*(volatile unsigned *)0x1181E900u)          /* midi-settings flags: bit 4 = PROG CH START 0 */
#define GATE ((int (*)(int, int, int, int))0xC00B2D0C)         /* gate_trampoline -> midi_gate -> the stock Program Change */
#define KNOBS (*(volatile int *)0xC009D398)                 /* knob pages shown, 0 = cover */
#define CURSOR (*(volatile signed char *)0xC009C064)       /* cursor of view 0 */
#define VIEW (*(volatile unsigned *)0xC009D8F8)             /* play-mode view */
#define CURSOR_SLOT ((volatile unsigned *)0xC00EE748)       /* [6 x view + cursor]: the slot under it */
#define MENU_NAME (*(volatile unsigned *)0xC00F60DC)        /* MENU7 word 6 (mixer.S): the last menu entry's name */
#define FONT_GLYPH(c) (((const unsigned char *)0xC00E87D8) + 7 * (unsigned char)(c))
#endif

extern const char scnx_s_save[], scnx_s_saved[];

static const unsigned char WID[9] = { 13, 13, 13, 8, 8, 8, 8, 9, 8 };
static const unsigned char BIT[9] = { 29, 42, 55, 68, 76, 84, 92, 100, 128 };

static unsigned get(const volatile unsigned char *r, int bit, int w)
{
    unsigned v = 0;
    int i;
    for (i = 0; i < w; i++, bit++) v |= (unsigned)(r[bit >> 3] >> (bit & 7) & 1) << i;
    return v;
}

static void put(volatile unsigned char *r, int bit, int w, unsigned v)
{
    int i;
    for (i = 0; i < w; i++, bit++) {
        if (v >> i & 1) r[bit >> 3] |= (unsigned char)(1u << (bit & 7));
        else r[bit >> 3] &= (unsigned char)~(1u << (bit & 7));
    }
}

/* the blob of a 256-byte record image (what scn.c's scn_load builds from a blob, backwards) */
static void rec_blob(const unsigned char *rec, unsigned char *b)
{
    int i, k, pos;
    for (i = 0; i < 64; i++) b[i] = 0;
    i = (int)get(rec, BIT[2], 13);
    b[0] = (unsigned char)(i > 255 ? 255 : i);
    for (k = 0; k < 5; k++) {
        const unsigned char *sl = rec + 18 * (k + 1);
        pos = 0;
        for (i = 0; i < 9; i++) {
            put(b + 4 + 12 * k, pos, WID[i], get(sl, BIT[i], WID[i]));
            pos += WID[i];
        }
        b[4 + 12 * k + 11] = sl[0] & 1;
    }
}

/* the live sound as a blob; fields the live state does not own are taken from `stored` */
static void live_blob(unsigned char *b, const unsigned char *stored)
{
    int i, k, pos;
    int xs = -1, xk = -1;
    const unsigned char *m = CACHE + 256 + 111;                 /* expression meta: 'E', slot, knob, ... (0x30 + n) */
    if (m[0] == 'E' && m[1] > '0' && m[1] <= '5' && m[2] > '0' && m[2] <= '9') {
        xs = m[1] - '0';
        xk = m[2] - '0' - 1;
    }
    for (i = 0; i < 64; i++) b[i] = 0;
    i = (int)LIVE[4];
    b[0] = (unsigned char)(i < 0 ? 0 : i > 255 ? 255 : i);
    for (k = 0; k < 5; k++) {
        const unsigned *w = LIVE + 11 * (k + 1);
        int amp = (w[1] >> 24 & 15) == 4;
        pos = 0;
        for (i = 0; i < 9; i++) {
            unsigned v = w[2 + i];
            if ((amp && i == 7) || (xs == k + 1 && xk == i)) v = get(stored + 4 + 12 * k, pos, WID[i]);
            put(b + 4 + 12 * k, pos, WID[i], v);
            pos += WID[i];
        }
        b[4 + 12 * k + 11] = (unsigned char)(w[0] & 1);
    }
}

static int active(void)
{
    return ST(3) == STATE_MAGIC && ST(1) < 4 && LIVE[1] == SCENE_FXID && (unsigned)CUR_PATCH < (unsigned)NPATCH;
}

static int dirty(void)
{
    unsigned char st[64], lv[64];
    int i;
    if (!active()) return 0;
    rec_blob(CACHE + 256 * ST(1), st);
    live_blob(lv, st);
    for (i = 0; i < 64; i++)
        if (st[i] != lv[i]) return 1;
    return 0;
}

#if SCNX_HOSTED
int scnx_dirty(void) { return dirty(); }
#endif

static int table_ok(void)
{
    return TAB[0] == (MAGIC & 255) && TAB[1] == (MAGIC >> 8 & 255) && TAB[2] == (MAGIC >> 16 & 255) && TAB[3] == (MAGIC >> 24);
}

/* 1 = saved, 0 = nothing to save into */
int scnx_save(void)
{
    unsigned s = ST(1);
    int rig = CUR_PATCH, i, t;
    if (!active()) return 0;
    if (s == 0) {
        STOCK_SAVE();
        REC_LOAD(rig, CACHE);                                    /* scene A's cache = what was just saved */
    } else {
        unsigned char st[64], lv[64];
        volatile unsigned char *base;
        if (!table_ok()) return 0;
        base = TAB + T_SCENES + 64 * (3 * rig);
        rec_blob(CACHE + 256 * s, st);
        live_blob(lv, st);
        if (TAB[T_VALID + rig] != 1) {                           /* no scenes yet: the table starts as what plays now */
            for (t = 0; t < 3; t++) {
                unsigned char b[64];
                rec_blob(CACHE + 256 * (t + 1), b);
                for (i = 0; i < 64; i++) base[64 * t + i] = b[i];
            }
            if (CACHE[256 + 111] == 'E')
                for (i = 0; i < 8; i++) TAB[T_META + 8 * rig + i] = CACHE[256 + 111 + i];
            TAB[T_VALID + rig] = 1;
        }
        for (i = 0; i < 64; i++) base[64 * (s - 1) + i] = lv[i];
        SAVE_SETTINGS_ALL();
        SCN_LOAD(rig, CACHE);
    }
    MENU_NAME = (unsigned)scnx_s_saved;
    return 1;
}

static void px(int x, int y)                                      /* invert */
{
    volatile unsigned char *p = FB + ((y >> 3) << 7) + x;
    *p ^= (unsigned char)(1u << (y & 7));
}

static void pset(int x, int y, int v)
{
    volatile unsigned char *p = FB + ((y >> 3) << 7) + x;
    unsigned char b = (unsigned char)(1u << (y & 7));
    if (v) *p |= b;
    else *p &= (unsigned char)~b;
}

static void rect(int x0, int y0, int x1, int y1, int fill)        /* fill 1: solid, 0: 1-px outline */
{
    int x, y;
    for (y = y0; y <= y1; y++)
        for (x = x0; x <= x1; x++) pset(x, y, fill || x == x0 || x == x1 || y == y0 || y == y1);
}

static void gl(int c, int x, int y, int s, int inv)               /* a stock 6 x 7 glyph, every dot s x s; inv draws it as holes */
{
    const unsigned char *f = FONT_GLYPH(c);
    int j, r, a, b;
    for (j = 0; j < 6; j++)
        for (r = 0; r < 7; r++)
            if (f[j] >> r & 1)
                for (a = 0; a < s; a++)
                    for (b = 0; b < s; b++) pset(x + j * s + a, y + r * s + b, !inv);
}

/* big digits 0-9 and letters A-D (index 10-13): 5 x 9 dots, one row per byte (bit 4 = left), every dot drawn 3 x 3 */
static const unsigned char BIGF[14][9] = {
    { 14, 17, 17, 17, 17, 17, 17, 17, 14 }, { 4, 12, 20, 4, 4, 4, 4, 4, 31 },   { 14, 17, 1, 1, 2, 4, 8, 16, 31 },
    { 14, 17, 1, 1, 14, 1, 1, 17, 14 },     { 2, 6, 10, 18, 18, 31, 2, 2, 2 }, { 31, 16, 16, 16, 30, 1, 1, 17, 14 },
    { 14, 17, 16, 16, 30, 17, 17, 17, 14 }, { 31, 1, 1, 2, 2, 4, 4, 4, 4 },    { 14, 17, 17, 17, 14, 17, 17, 17, 14 },
    { 14, 17, 17, 17, 15, 1, 1, 17, 14 },   { 14, 17, 17, 17, 31, 17, 17, 17, 17 }, { 30, 17, 17, 17, 30, 17, 17, 17, 30 },
    { 14, 17, 16, 16, 16, 16, 16, 17, 14 }, { 30, 17, 17, 17, 17, 17, 17, 17, 30 },
};

static void big(int i, int x, int y, int inv)                     /* 15 x 27 */
{
    int r, c, a, b;
    for (r = 0; r < 9; r++)
        for (c = 0; c < 5; c++)
            if (BIGF[i][r] >> (4 - c) & 1)
                for (a = 0; a < 3; a++)
                    for (b = 0; b < 3; b++) pset(x + 3 * c + a, y + 3 * r + b, !inv);
}

/* effect id group (bits 24-27) -> 3-letter type; 0 = empty slot */
static const char GROUP[10][4] = { "---", "CMP", "FLT", "DRV", "AMP", "FX ", "MOD", "SFX", "DLY", "RVB" };

/* The rig screen, drawn over the stock cover: layout of the C3 sample (128 x 64, frame x 2-125, y 2-61). */
static void rig_screen(int unsaved)
{
    int i, k, n = CUR_PATCH + 1, t = 0, len = 10, sel = -1, s, x0;
    for (i = 0; i < 1024; i++) FB[i] = 0;
    rect(2, 2, 125, 61, 0);
    while (len > 0 && (CACHE[111 + len - 1] <= ' ' || CACHE[111 + len - 1] > '~')) len--;
    s = len <= 8 ? 2 : 1;
    x0 = (128 - len * 6 * s) >> 1;
    for (i = 0; i < len; i++) gl(CACHE[111 + i], x0 + i * 6 * s, s == 2 ? 4 : 6, s, 0);
    while (n >= 10) { n -= 10; t++; }
    big(t, 17, 20, 0);
    big(n, 36, 20, 0);
    rect(70, 19, 121, 47, 1);
    big(10 + (int)ST(1), 88, 20, 1);
    if (VIEW < 6u && CURSOR >= 0 && CURSOR < 6) sel = (int)CURSOR_SLOT[6 * VIEW + CURSOR];
    for (k = 1; k <= 5; k++) {
        unsigned fx = LIVE[11 * k + 1], g = fx >> 24 & 15;
        int on = (int)(LIVE[11 * k] & 1) && fx != 0, x = 5 + 24 * (k - 1);
        const char *lb = GROUP[fx == 0 ? 0 : g < 10 ? g : 5];
        rect(x, 49, x + 20, 59, on);
        for (i = 0; i < 3; i++) gl(lb[i], x + 1 + 6 * i, 51, 1, on);
        if (k == sel) rect(x, 60, x + 20, 60, 1);
    }
    if (unsaved) {
        rect(4, 3, 12, 11, 1);
        gl('*', 5, 4, 1, 1);
    }
    FB_DIRTY_SET(0xFF);
}

/* The rig screen is shown on request, not whenever the cover would be: engine state words 8-14 (free, 0xC011BEE0..) keep
 * [8] shown, [9] last mode was not play, [10] knob pages were up, [11] slot under the cursor, [12] patch, [13] scene, [14] init.
 *   - on: a new patch (or boot), a new scene while the cover is up, and EXIT (middle button) from a knob page on the same slot
 *   - off: any other mode (effect select, menus, lists), and any knob page
 * so replacing an effect or editing leaves the stock screens alone. */
#define RIG_SHOWN 8
#define RIG_MODE 9
#define RIG_KNOBS 10
#define RIG_SLOT 11
#define RIG_PATCH 12
#define RIG_SCENE 13
#define RIG_INIT 14
#define RIG_SIG 15
#define RIG_MAGIC 0x52494731u

static unsigned cursor_slot(void)
{
    unsigned c = (unsigned)(int)CURSOR, v = (unsigned)VIEW;
    return (v < 6 && c < 6) ? (unsigned)CURSOR_SLOT[6 * v + c] : 0xFFu;
}

/* the effects in the chain and their on states: replacing, adding or removing an effect changes it */
static unsigned chain_sig(void)
{
    unsigned h = 0;
    int k;
    for (k = 1; k <= 5; k++) h = (h << 5 | h >> 27) ^ LIVE[11 * k + 1] ^ (LIVE[11 * k] & 1) << 3;
    return h;
}

static void rig_track(void)
{
    unsigned slot = cursor_slot(), knobs = KNOBS != 0, patch = (unsigned)CUR_PATCH, scene = ST(1), sig = chain_sig();
    if (ST(RIG_INIT) != RIG_MAGIC) {                            /* first draw since boot */
        ST(RIG_INIT) = RIG_MAGIC;
        ST(RIG_SHOWN) = 1;
        ST(RIG_MODE) = 0;
    } else if (patch != ST(RIG_PATCH)) {
        ST(RIG_SHOWN) = 1;
    } else if (MODE || PENDING) {
        ST(RIG_SHOWN) = 0;
    } else if (ST(RIG_MODE)) {                                  /* back from another mode (effect select, a list...) */
        ST(RIG_SHOWN) = 0;
    } else if (knobs) {
        ST(RIG_SHOWN) = 0;
    } else if (slot != ST(RIG_SLOT) || sig != ST(RIG_SIG)) {   /* moved to another effect, or the chain was edited (an effect replaced) */
        if (scene == ST(RIG_SCENE)) ST(RIG_SHOWN) = 0;
        else ST(RIG_SHOWN) = 1;
    } else if (scene != ST(RIG_SCENE)) {
        ST(RIG_SHOWN) = 1;
    } else if (ST(RIG_KNOBS) && slot == ST(RIG_SLOT)) {         /* EXIT from a knob page */
        ST(RIG_SHOWN) = 1;
    }
    ST(RIG_MODE) = (MODE || PENDING) ? 1 : 0;
    ST(RIG_KNOBS) = knobs;
    ST(RIG_SLOT) = slot;
    ST(RIG_PATCH) = patch;
    ST(RIG_SCENE) = scene;
    ST(RIG_SIG) = sig;
}

/* The draw hook. */
int scnx_draw(int a4)
{
    if (MODE == 0) MENU_NAME = (unsigned)scnx_s_save;          /* on the play screen the menu entry reads SAVE SCENE again */
    rig_track();
    if (!MODE && !PENDING && OVL0 == -1) {
        int d = dirty();
        if (ST(RIG_SHOWN) && !KNOBS && active()) {              /* the rig screen replaces the cover (and the scene badge) */
            rig_screen(d);
            return LBOX(a4);
        }
        if (d) {
            int x, y, j, r;
            const unsigned char *f = FONT_GLYPH('*');
            for (y = 1; y <= 9; y++)
                for (x = 108; x <= 114; x++) px(x, y);
            for (j = 0; j < 6; j++)
                for (r = 0; r < 7; r++)
                    if (f[j] >> r & 1) px(109 + j, 2 + r);
            FB_DIRTY_SET(3);
        }
    }
    return BADGE(a4);
}

/* Program Change (hook at 0xC00AEE90, replaces the stock call into midi_gate): A = the message type (1 = PC), B = status/channel,
 * C = the program number, D = 0. On a scene rig (SCENE.ZDL in slot 0), a PC to the patch that is already loaded does nothing: the stock
 * reload would drop the effects' tails and glitch the sound on every scene change. Every other PC goes on to the gate as stock. */
int scnx_pc(int type, int ch, int pc, int z)
{
    int eff = pc - ((MIDI_FLAGS & 16u) ? 0 : 1);
    if (type == 1 && LIVE[1] == SCENE_FXID && (unsigned)CUR_PATCH < (unsigned)NPATCH && CUR_PATCH == eff) return 0;
    return GATE(type, ch, pc, z);
}
