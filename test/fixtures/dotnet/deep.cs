class Program { static int Deep(int n) { return Deep(n + 1) + 1; } static void Main() { Deep(0); } }
