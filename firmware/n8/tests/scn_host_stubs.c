/* Host stubs for asm/scene/scn.c built with -DSCN_HOST (tests/test_scene_table.py). */
unsigned char host_tab[10064];
unsigned char host_byte;
unsigned host_state[16];
int host_cur;
unsigned char host_out[4096];
int host_out_n;
int host_msgs;
int host_saves;

void host_send(const unsigned char *m, int n)
{
    int i;
    for (i = 0; i < n && host_out_n < (int)sizeof host_out; i++) host_out[host_out_n++] = m[i];
    host_msgs++;
}

void host_save(void) { host_saves++; }

unsigned char host_flash[64][128];
int host_flash_has[64];
int host_rec_load(int id, void *buf)
{
    int i;
    if (id < 0 || id >= 64 || !host_flash_has[id]) return 1;
    for (i = 0; i < 122; i++) ((unsigned char *)buf)[i] = host_flash[id][i];
    return 0;
}
