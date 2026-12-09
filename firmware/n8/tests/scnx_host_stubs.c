/* Host stubs for asm/scene/scnsave.c built with -DSCNX_HOST together with scn.c -DSCN_HOST and tests/scn_host_stubs.c. */
unsigned host_live[66];
unsigned char host_cache[1024];
int host_mode, host_pending, host_stock_saves, host_settings_saves, host_load_calls;
unsigned char host_fb[1024];
unsigned host_menu_name;
int host_knobs, host_cursor, host_view;
unsigned host_cursor_slot[36];
#include "scnx_font7.inc"
const char scnx_s_save[] = "SAVE SCENE";
const char scnx_s_saved[] = "SAVED";
int host_gate_calls, host_gate_args[4], host_midi_flags;
int host_gate(int a, int b, int c, int d) { host_gate_calls++; host_gate_args[0] = a; host_gate_args[1] = b; host_gate_args[2] = c; host_gate_args[3] = d; return 7; }
