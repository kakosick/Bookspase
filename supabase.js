const SUPABASE_URL = "https://hzijbnssxuyxkxtvwvrm.supabase.co";

const SUPABASE_KEY = "sb_publishable_iwhRSfjW31r--gVrWOmclQ_gOkJmm0U";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

async function testSupabase() {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
        console.error("Ошибка подключения:", error.message);
    } else {
        console.log("Supabase подключён!");
        console.log("Текущая сессия:", data.session);
    }
}

testSupabase();
