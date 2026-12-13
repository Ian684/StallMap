// A fresh reset precedes each scenario. Payload scrambling exercises all 32 bits.
template<class DUT> bool verify(int cases){
    DUT d;
    auto eval=[&](int clk){d.p_clk.data[0]=clk;d.step();};
    auto payload=[](uint32_t id){return id*0x9e3779b9u ^ 0x8735a42bu;};
    for(int k=0;k<cases;k++){
        int n;
        if(!(std::cin>>n))return false;
        d.p_rst.data[0]=1;
        eval(0);eval(1);
        d.p_rst.data[0]=0;
        for(int t=0;t<n;t++){
            int en,ready,in,ir,out;
            if(!(std::cin>>en>>ready>>in>>ir>>out))return false;
            d.p_en.data[0]=en;
            d.p_ory.data[0]=ready;
            d.p_iv.data[0]=in!=0;
            d.p_din.data[0]=payload(in);
            eval(0);
            if(d.p_ir.data[0]!=ir||d.p_ov.data[0]!=(out!=0)||
               (out&&d.p_dout.data[0]!=payload(out))){
                std::cerr<<"Mismatch case "<<k<<" cycle "<<t<<"\n";
                return false;
            }
            eval(1);
        }
        std::cout<<n<<" cycles matched\n";
    }
    return true;
}
