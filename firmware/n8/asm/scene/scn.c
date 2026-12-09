/* Native scene storage (N2): the scene table in record 50 and its SysEx.
 *
 * The table sits at the end of R50 (0xC0116000 + 11228), 10,064 bytes, saved with record 50 by the stock save:
 *   +0    magic "SCN1", +4 version, +8 [50] valid byte per patch (1 = its scenes are in the table), +58..+63 free
 *   +64   [50][8] expression meta, the 8 name bytes the engine reads: 'E', slot, param, curve, minHi, minLo, maxHi, maxLo
 *   +464  [50][3][64] scenes B, C, D of each patch:
 *           byte 0 trim, 1-3 free, then 5 slots of 12 bytes: 11 bytes with the nine knob values packed LSB first
 *           (widths 13 13 13 8 8 8 8 9 8 = 88 bits), then one byte, bit 0 = effect on.
 * Scene A is the patch record itself. The engine (ss/firmware/midistomp_patch/scene_engine_asm.py) calls scn_load when a patch
 * is loaded: it fills cache 1-3 with patch-record images of the table's scenes, so the engine's own code reads them as before.
 * A patch 1-12 whose valid byte is 0 returns 0 and the engine falls back to the shadow patches 12 + 3 * patch + n; a patch 13-50 without scenes gets scene A
 * as B-D (the engine then changes nothing on a scene switch).
 *
 * SysEx F0 7D 'S' 'C' 'N' cmd nonce args F7 (watched byte by byte from scn_vec.asm, chained after diag_me). Packed = groups of 7
 * led by their high bits, as the MIDISTOMP SysEx (asm/diag/diag.c). Every reply echoes the nonce.
 *   01 hello                -> 61 nonce version 50 table-ok [50 valid bytes]
 *   02 p s + 64 B packed    -> 62 p s status       (write scene s 0-2 of patch p)
 *   03 p + 8 meta bytes     -> 63 p status
 *   04 p v                  -> 64 p v status       (valid byte of p = v; v 2 = clear all; saves record 50 unless v has bit 4 (0x10) set; p 127 = save only)
 *   05 p s                  -> 65 p s + 64 B packed (read back)
 *   06 p                    -> 66 p + 8 meta bytes
 *   07 p                    -> 67 p status         (patch p 0-11: scenes B-D and expression meta taken from its shadow patches
 *                                                   12 + 3p + n, valid = 1; creates the table if there is none; no save)
 *   status 0 ok, 1 bad argument, 2 no table (PUT/META before a CLEAR creates it)
 * The C must not use B14 (the OS's data pointer). */

#define FN(addr, ret, args) ((ret (*) args)(addr))
#define B14 0xC00EF748u
#define MIDI_BYTE (*(volatile unsigned char *)(B14 + 226))
#define MIDI_SEND FN(0xC00AD664, void, (const unsigned char *, int))
#define SAVE_SETTINGS FN(0xC00BA3E4, void, (int *))
#define SETTINGS_WORDS ((int *)0xC009D8F8)
#define CUR_PATCH (*(volatile int *)(B14 + 324))
#define REC_LOAD FN(0xC00B4AAC, int, (int, void *))                  /* 0: loaded */
#define ENGINE_STATE ((volatile unsigned *)0xC011BEC0u)     /* scene_engine_asm.py ADDR_SCENE_STATE: [3] = its magic */

#ifdef SCN_HOST
extern unsigned char host_tab[];
extern unsigned char host_byte;
extern unsigned host_state[8];
#undef MIDI_BYTE
#undef ENGINE_STATE
#undef CUR_PATCH
#define TAB host_tab
#define MIDI_BYTE host_byte
#define ENGINE_STATE host_state
#define CUR_PATCH host_cur
extern int host_cur;
extern void host_send(const unsigned char *, int);
extern void host_save(void);
#undef MIDI_SEND
#undef SAVE_SETTINGS
#define MIDI_SEND host_send
#undef REC_LOAD
#define REC_LOAD host_rec_load
extern int host_rec_load(int, void *);
#define SAVE_SETTINGS(x) host_save()
#else
#define TAB ((volatile unsigned char *)0xC0118BDCu)
#endif

#define NPATCH 50
#define MAGIC 0x314E4353u                 /* "SCN1" */
#define T_VALID 8
#define T_META 64
#define T_SCENES 464
#define T_SIZE (T_SCENES + NPATCH * 3 * 64)
#define STATE_MAGIC_W 3

static const unsigned char WID[9] = { 13, 13, 13, 8, 8, 8, 8, 9, 8 };
static const unsigned char BIT[9] = { 29, 42, 55, 68, 76, 84, 92, 100, 128 };   /* in the 18-byte slot of a patch record */

unsigned scn_b3;
static unsigned char sx[96];
static int sx_n;

static int ok(void)
{
    return TAB[0] == (MAGIC & 255) && TAB[1] == (MAGIC >> 8 & 255) && TAB[2] == (MAGIC >> 16 & 255) && TAB[3] == (MAGIC >> 24);
}

#define SCENE(p, s) (TAB + T_SCENES + 64 * (3 * (p) + (s)))
#define META(p) (TAB + T_META + 8 * (p))

static void put(unsigned char *r, int bit, int w, unsigned v)     /* the w-bit v at bit offset `bit` of r, LSB first */
{
    int i;
    for (i = 0; i < w; i++, bit++) {
        if (v >> i & 1) r[bit >> 3] |= (unsigned char)(1u << (bit & 7));
        else r[bit >> 3] &= (unsigned char)~(1u << (bit & 7));
    }
}

static unsigned get(const volatile unsigned char *r, int bit, int w)
{
    unsigned v = 0;
    int i;
    for (i = 0; i < w; i++, bit++) v |= (unsigned)(r[bit >> 3] >> (bit & 7) & 1) << i;
    return v;
}

/* The engine, at a patch load: fills cache + 256 * (1..3) with record images of scenes B-D. 1 = from the table, 0 = use the shadow patches. */
int scn_load(int rig, unsigned char *cache)
{
    int s, k, i;
    if ((unsigned)rig >= NPATCH) return 0;
    if (!ok() || TAB[T_VALID + rig] != 1) {
        if (rig < 12) return 0;                                 /* the shadow patches 12 + 3 * rig + n */
        for (s = 1; s < 4; s++)                                 /* no scenes yet: B-D are scene A, a switch changes nothing */
            for (i = 0; i < 256; i++) cache[256 * s + i] = cache[i];
        return 1;
    }
    for (s = 0; s < 3; s++) {
        unsigned char *r = cache + 256 * (s + 1);
        const volatile unsigned char *b = SCENE(rig, s);
        for (i = 0; i < 256; i++) r[i] = 0;
        put(r, BIT[2], 13, b[0]);                               /* trim: slot 0, knob 3 */
        for (k = 0; k < 5; k++) {
            unsigned char *sl = r + 18 * (k + 1);
            const volatile unsigned char *p = b + 4 + 12 * k;
            int pos = 0;
            for (i = 0; i < 9; i++) {
                put(sl, BIT[i], WID[i], get(p, pos, WID[i]));
                pos += WID[i];
            }
            sl[0] |= p[11] & 1;
        }
    }
    {
        unsigned char *n = cache + 256 + 111;                   /* expression meta, where the Scene-B record's name is */
        for (i = 0; i < 8; i++) n[i] = META(rig)[i];
    }
    return 1;
}

/* ---- SysEx ---------------------------------------------------------------------------------------------------- */
static void reply(int cmd, const unsigned char *d, int n)
{
    unsigned char m[96];
    int i;
    m[0] = 0xF0; m[1] = 0x7D; m[2] = 'S'; m[3] = 'C'; m[4] = 'N'; m[5] = (unsigned char)cmd; m[6] = sx[5];
    for (i = 0; i < n; i++) m[7 + i] = d[i];
    m[7 + n] = 0xF7;
    MIDI_SEND(m, 8 + n);
}

static int pack(const volatile unsigned char *e, int n, unsigned char *d)
{
    int i, j = 0, h = 0, k = 7;
    for (i = 0; i < n; i++, k++) {
        if (k == 7) { k = 0; h = j++; d[h] = 0; }
        if (e[i] & 0x80) d[h] |= 0x40 >> k;
        d[j++] = e[i] & 0x7F;
    }
    return j;
}

static void unpack(const unsigned char *s, int n, volatile unsigned char *d)
{
    int i, j = 0, h = 0, k = 7;
    for (i = 0; i < n; i++, k++) {
        if (k == 7) { k = 0; h = j++; }
        d[i] = s[j++] | (s[h] << (k + 1) & 0x80);
    }
}

static void clear(void)
{
    int i;
    for (i = 0; i < T_SIZE; i++) TAB[i] = 0;
    TAB[0] = MAGIC & 255; TAB[1] = MAGIC >> 8 & 255; TAB[2] = MAGIC >> 16 & 255; TAB[3] = MAGIC >> 24;
    TAB[4] = 1;
}

static void restart_engine(void)                    /* it re-reads the patch played, from the table */
{
    ENGINE_STATE[STATE_MAGIC_W] = 0;
}

static unsigned char rec[256];

static int migrate(int p)                           /* the shadow patches of rig p into the table */
{
    int s, k, i;
    if (p >= 12) return 1;
    if (!ok()) clear();
    for (s = 0; s < 3; s++) {
        unsigned char *b = (unsigned char *)SCENE(p, s);
        unsigned t;
        if (REC_LOAD(12 + 3 * p + s, rec)) return 1;
        for (i = 0; i < 64; i++) b[i] = 0;
        t = get(rec, BIT[2], 13);
        b[0] = (unsigned char)(t > 255 ? 255 : t);
        for (k = 0; k < 5; k++) {
            const unsigned char *sl = rec + 18 * (k + 1);
            int pos = 0;
            for (i = 0; i < 9; i++) {
                put(b + 4 + 12 * k, pos, WID[i], get(sl, BIT[i], WID[i]));
                pos += WID[i];
            }
            b[4 + 12 * k + 11] = sl[0] & 1;
        }
        if (s == 0) {
            unsigned char *m = (unsigned char *)META(p);
            for (i = 0; i < 8; i++) m[i] = rec[111] == 'E' ? rec[111 + i] & 0x7F : 0;
        }
    }
    TAB[T_VALID + p] = 1;
    return 0;
}

/* sx[0] = 0x7D, 'S', 'C', 'N', sx[4] cmd, sx[5] nonce, sx[6..] args; n bytes after F0 */
static void done(int n)
{
    unsigned char d[96];
    int i, p = sx[6];
    int cmd = sx[4];
    if (cmd == 1 && n == 6) {
        d[0] = 1; d[1] = NPATCH; d[2] = ok();
        for (i = 0; i < NPATCH; i++) d[3 + i] = ok() ? TAB[T_VALID + i] & 1 : 0;
        reply(0x61, d, 3 + NPATCH);
    } else if (cmd == 2 && n == 8 + 74) {
        int s = sx[7], st = 0;
        if (p >= NPATCH || s > 2) st = 1;
        else if (!ok()) st = 2;
        else unpack(sx + 8, 64, SCENE(p, s));
        d[0] = (unsigned char)p; d[1] = (unsigned char)s; d[2] = (unsigned char)st;
        reply(0x62, d, 3);
    } else if (cmd == 3 && n == 7 + 8) {
        int st = 0;
        if (p >= NPATCH) st = 1;
        else if (!ok()) st = 2;
        else for (i = 0; i < 8; i++) META(p)[i] = sx[7 + i];
        d[0] = (unsigned char)p; d[1] = (unsigned char)st;
        reply(0x63, d, 2);
    } else if (cmd == 4 && n == 8) {
        int ns = sx[7] & 0x10, v = sx[7] & 0x0F, st = 0;
        if (v == 2) clear();
        else if (p < NPATCH && ok() && v < 2) { TAB[T_VALID + p] = (unsigned char)v; if (p == CUR_PATCH) restart_engine(); }
        else if (p != 127 || !ok()) st = ok() ? 1 : 2;
        if (!st) { if (v == 2) restart_engine(); if (!ns) SAVE_SETTINGS(SETTINGS_WORDS); }
        d[0] = (unsigned char)p; d[1] = (unsigned char)v; d[2] = (unsigned char)st;
        reply(0x64, d, 3);
    } else if (cmd == 5 && n == 8) {
        int s = sx[7];
        d[0] = (unsigned char)p; d[1] = (unsigned char)s;
        if (p >= NPATCH || s > 2 || !ok()) { d[2] = 1; reply(0x65, d, 3); }
        else reply(0x65, d, 2 + pack(SCENE(p, s), 64, d + 2));
    } else if (cmd == 7 && n == 7) {
        d[0] = (unsigned char)p; d[1] = (unsigned char)migrate(p);
        reply(0x67, d, 2);
    } else if (cmd == 6 && n == 7) {
        d[0] = (unsigned char)p;
        if (p >= NPATCH || !ok()) { d[1] = 1; reply(0x66, d, 2); }
        else { for (i = 0; i < 8; i++) d[1 + i] = META(p)[i]; reply(0x66, d, 9); }
    }
}

static void sx_byte(unsigned b)
{
    if (b >= 0xF8) return;                      /* realtime bytes may come inside a message */
    if (b == 0xF0) { sx_n = 1; return; }
    if (b == 0xF7) { if (sx_n >= 7) done(sx_n - 1); sx_n = 0; return; }
    if (b & 0x80 || sx_n > 90) { sx_n = 0; return; }
    sx[sx_n - 1] = (unsigned char)b;
    if (sx_n <= 4 && b != (unsigned char)"\x7D" "SCN"[sx_n - 1]) { sx_n = 0; return; }
    sx_n++;
}

void scn_mend(void)
{
    unsigned b = MIDI_BYTE;
    if (sx_n || b == 0xF0) sx_byte(b);
}
