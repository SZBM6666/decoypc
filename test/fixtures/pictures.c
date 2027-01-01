#include "guard.h"
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    BITMAPINFO info = {{sizeof(BITMAPINFOHEADER), 5, 7, 1, 24, BI_RGB}}; void *bits = 0; DIBSECTION whole = {0}; BITMAP shape = {0};
    HBITMAP picture = CreateDIBSection(0, &info, DIB_RGB_COLORS, &bits, 0, 0);
    int size = GetObjectA(picture, sizeof whole, &whole);
    say("whole %d %d\n", size == sizeof whole, whole.dsBm.bmBits == bits && bits != 0);
    say("shape %d %d %d %d\n", (int)whole.dsBm.bmWidth, (int)whole.dsBm.bmHeight, (int)whole.dsBm.bmWidthBytes, whole.dsBm.bmBitsPixel);
    say("header %d %d %d %d\n", (int)whole.dsBmih.biSize, (int)whole.dsBmih.biWidth, whole.dsBmih.biBitCount, (int)whole.dsBmih.biSizeImage);
    size = GetObjectA(picture, sizeof shape, &shape);
    say("short %d %d\n", size == sizeof shape, shape.bmBits == bits);
    HBITMAP mask = CreateBitmap(17, 3, 1, 1, 0); size = GetObjectA(mask, sizeof whole, &whole);
    say("mask %d %d %d\n", size == sizeof shape, (int)whole.dsBm.bmWidthBytes, whole.dsBm.bmBitsPixel);
    return 0;
}
