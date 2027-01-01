#include <stdio.h>
#include "guard.h"

int main(int words_given, char **words) {
    char folder[MAX_PATH], line[128];
    GetTempPathA(sizeof folder, folder);
    strcat(folder, "plain-settings.ini");
    FILE *file = fopen(folder, "w");
    fprintf(file, "size=%d\nname=%s\n", 12, "example");
    fclose(file);
    file = fopen(folder, "r");
    while (fgets(line, sizeof line, file)) printf("read %s", line);
    fclose(file);
    remove(folder);
    double value = 0;
    for (int i = 1; i < 100; i++) value += 1.0 / i;
    printf("sum %.4f arguments %d\n", value, words_given);
    return 0;
}
